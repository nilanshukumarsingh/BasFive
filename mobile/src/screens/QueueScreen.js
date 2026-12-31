import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { io } from 'socket.io-client';
import { api, API_BASE, generateIdempotencyKey } from '../api';
import { getGeminiKey } from '../utils/aiKeyStore';
import { getShopImage } from '../utils/shopImages';
import { getLeaveCue } from '../utils/eta';
import { notifySuccess, tapLight, tapMedium } from '../utils/haptics';
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_BOTTOM, SAFE_TOP } from '../theme';

const QUICK_PROMPTS = [
  'Services & prices?',
  'What if I am late?',
  'How long is the wait?',
];

const STEPS = ['Booked', 'Waiting', 'Called', 'Done'];

function parseServices(text = '') {
  const match = text.match(/Services:\s*([^.]+)/i);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((raw) => {
      const clean = raw.trim();
      const priceMatch = clean.match(/Rs\s*(\d+)/i);
      const minsMatch = clean.match(/(\d+)\s*mins?/i);
      const name = clean
        .replace(/Rs\s*\d+\+?/i, '')
        .replace(/\(\s*\d+\s*mins?\s*\)/i, '')
        .replace(/\(\s*quote after check\s*\)/i, '')
        .trim();
      return {
        raw: clean,
        name: name || clean,
        price: priceMatch ? Number(priceMatch[1]) : null,
        mins: minsMatch ? Number(minsMatch[1]) : null,
      };
    })
    .filter((s) => s.name);
}

export default function QueueScreen({ shop, user, onUserUpdate, onTokensChanged, onBack }) {
  const { palette } = useAppTheme();
  const colors = palette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [activeToken, setActiveToken] = useState(null);
  const [analytics, setAnalytics] = useState([]);
  const [selectedBarIdx, setSelectedBarIdx] = useState(null);
  const [cart, setCart] = useState({}); // { [serviceName]: quantity }
  const [menuSearch, setMenuSearch] = useState('');
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [booking, setBooking] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('Now');
  const [ratingVal, setRatingVal] = useState(0);
  const [ratingMsg, setRatingMsg] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const [showPolicy, setShowPolicy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [countdownSecs, setCountdownSecs] = useState(0);

  // Shop AI sheet state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [chat, setChat] = useState([
    {
      role: 'ai',
      text: `Ask anything about ${shop.name} — pricing, timings, or late rules.`,
      source: 'Live shop context',
    },
  ]);

  const idempotencyKeyRef = useRef(generateIdempotencyKey(shop.id));
  const services = useMemo(
    () => parseServices(shop.servicesAndPolicy),
    [shop.servicesAndPolicy]
  );

  const changeQty = (name, delta) => {
    setCart((prev) => {
      const nextQty = (prev[name] || 0) + delta;
      if (nextQty <= 0) {
        const { [name]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [name]: nextQty };
    });
  };

  const filteredServices = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => s.name.toLowerCase().includes(q));
  }, [services, menuSearch]);

  // Keep the main shop page compact (show 4 initially); full menu opens in its own full-screen modal
  const MENU_PREVIEW_LIMIT = 4;
  const visibleServices = useMemo(
    () => services.slice(0, MENU_PREVIEW_LIMIT),
    [services]
  );
  const hiddenMenuCount = Math.max(0, services.length - visibleServices.length);

  const selectedTotals = useMemo(() => {
    let count = 0;
    let price = 0;
    let mins = 0;
    for (const s of services) {
      const qty = cart[s.name] || 0;
      if (qty > 0) {
        count += qty;
        price += (s.price || 0) * qty;
        mins += (s.mins || 0) * qty;
      }
    }
    return { count, price, mins };
  }, [services, cart]);

  const fetchMyToken = useCallback(async () => {
    try {
      const { data } = await api.get(`/api/tokens/mine?shopId=${shop.id}`);
      const live = (data.tokens || []).find((t) =>
        ['WAITING', 'CALLED'].includes(t.status)
      );
      setActiveToken(live || null);
      if (live) {
        if (live.status === 'CALLED' && (live.graceUntil || live.calledAt)) {
          const targetMs = live.graceUntil
            ? new Date(live.graceUntil).getTime()
            : new Date(live.calledAt).getTime() + (live.gracePeriodMs || 300000);
          setCountdownSecs(Math.max(0, Math.ceil((targetMs - Date.now()) / 1000)));
        } else {
          setCountdownSecs(live.estimatedWaitMins * 60);
        }
      }
    } catch (err) {
      console.warn('Could not sync token status:', err.message);
    }
  }, [shop.id]);

  useEffect(() => {
    fetchMyToken();
    api
      .get(`/api/shops/${shop.id}/analytics`)
      .then(({ data }) => {
        const list = data.analytics || [];
        setAnalytics(list);
        if (list.length > 0) setSelectedBarIdx(Math.min(list.length - 1, 4));
      })
      .catch(() => {});
    const poll = setInterval(fetchMyToken, 10000);
    const socket = io(API_BASE, { transports: ['websocket', 'polling'] });
    socket.emit('shop:join', shop.id);
    socket.on('queue:updated', () => {
      fetchMyToken();
      if (onTokensChanged) onTokensChanged();
    });
    return () => {
      clearInterval(poll);
      socket.emit('shop:leave', shop.id);
      socket.disconnect();
    };
  }, [fetchMyToken, shop.id, onTokensChanged]);

  useEffect(() => {
    if (!activeToken) return;
    const timer = setInterval(() => {
      setCountdownSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeToken]);

  const handleConfirmBook = async () => {
    setConfirmOpen(false);
    setBooking(true);
    setError('');
    setMessage('');
    try {
      const selectedItems = services
        .filter((s) => (cart[s.name] || 0) > 0)
        .map((s) => ({
          name: s.name,
          price: s.price,
          mins: s.mins,
          qty: cart[s.name],
        }));

      const { data } = await api.post(
        '/api/tokens/book',
        {
          shopId: shop.id,
          items: selectedItems,
          scheduledSlot: selectedSlot === 'Now' ? null : selectedSlot,
        },
        { headers: { 'Idempotency-Key': idempotencyKeyRef.current } }
      );
      setMessage(data.message);
      setActiveToken(data.token);
      setCart({});
      if (typeof data.walletBalance === 'number') {
        onUserUpdate({ ...user, walletBalance: data.walletBalance });
      }
      idempotencyKeyRef.current = generateIdempotencyKey(shop.id);
      await fetchMyToken();
      if (onTokensChanged) onTokensChanged();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not book token.');
    } finally {
      setBooking(false);
    }
  };

  const askRag = async (rawText) => {
    const q = (rawText ?? question).trim();
    if (!q || asking) return;
    setQuestion('');
    setAsking(true);
    setChat((prev) => [...prev, { role: 'user', text: q }]);
    try {
      const { key: userGeminiKey } = await getGeminiKey();
      const headers = userGeminiKey ? { 'X-Gemini-Key': userGeminiKey } : {};
      const { data } = await api.post(
        `/api/shops/${shop.id}/ask`,
        { question: q },
        { headers }
      );
      setChat((prev) => [
        ...prev,
        { role: 'ai', text: data.answer, source: data.source },
      ]);
    } catch (err) {
      setChat((prev) => [
        ...prev,
        {
          role: 'ai',
          text: err.response?.data?.error || 'Could not reach assistant right now.',
          source: 'error',
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const chartBars = useMemo(() => {
    const slice = [...analytics].slice(0, 5).reverse();
    const maxVal = Math.max(1, ...slice.map((r) => r.avgWaitMinutes));
    return slice.map((r) => ({
      ...r,
      pct: Math.max(14, Math.min(100, Math.round((r.avgWaitMinutes / maxVal) * 100))),
      label: new Date(r.hourBucket).toLocaleTimeString([], { hour: 'numeric' }),
    }));
  }, [analytics]);

  const activeBar =
    selectedBarIdx !== null && chartBars[selectedBarIdx]
      ? chartBars[selectedBarIdx]
      : chartBars[chartBars.length - 1] || null;

  const bestHour = useMemo(() => {
    if (!chartBars.length) return null;
    return chartBars.reduce((best, b) =>
      Number(b.avgWaitMinutes) < Number(best.avgWaitMinutes) ? b : best
    );
  }, [chartBars]);

  const openInMaps = () => {
    tapLight();
    const query =
      shop.lat && shop.lng
        ? `${shop.lat},${shop.lng}`
        : encodeURIComponent(shop.name);
    const url =
      Platform.OS === 'ios'
        ? `maps://?q=${query}`
        : `https://www.google.com/maps/search/?api=1&query=${query}`;
    Linking.openURL(url).catch(() => {});
  };

  const shareTokenPass = async () => {
    if (!activeToken) return;
    tapLight();
    try {
      await Share.share({
        message: `BasFive Token #${activeToken.tokenNumber} at ${shop.name} — ${activeToken.status} (Pos #${activeToken.position}, ~${activeToken.estimatedWaitMins}m wait).`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const graceTotalSecs = activeToken?.graceExtended ? 480 : 300;
  const gracePct =
    activeToken?.status === 'CALLED'
      ? Math.max(4, Math.min(100, Math.round((countdownSecs / graceTotalSecs) * 100)))
      : 100;

  const stepIndex = !activeToken
    ? -1
    : activeToken.status === 'WAITING'
    ? 1
    : activeToken.status === 'CALLED'
    ? 2
    : 3;

  const mins = String(Math.floor(countdownSecs / 60)).padStart(2, '0');
  const secs = String(countdownSecs % 60).padStart(2, '0');
  const projectedBalance = (Number(user.walletBalance) - Number(shop.depositAmount)).toFixed(2);

  return (
    <View style={styles.root}>
      {/* Open Flat Header (No Box) */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={onBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.backBtn}
        >
          <Text style={styles.backGlyph}>←</Text>
          <Text style={styles.backLabel}>Shops</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.aiTrigger}
          activeOpacity={0.8}
          onPress={() => setAiOpen(true)}
        >
          <Text style={styles.aiTriggerDot}>✦</Text>
          <Text style={styles.aiTriggerText}>Ask AI</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 104 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Editorial Shop Cover Image */}
        <Image
          source={getShopImage(shop.category)}
          style={styles.coverImg}
          resizeMode="cover"
        />

        {/* Editorial Shop Title */}
        <View style={styles.heroSection}>
          <View style={styles.statusLine}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: shop.isOpen ? colors.emerald : colors.danger },
              ]}
            />
            <Text style={styles.statusLineText}>
              {shop.isOpen ? 'OPEN NOW' : 'CLOSED'} · {shop.category.toUpperCase()}
            </Text>
          </View>

          <Text style={styles.shopTitle}>{shop.name}</Text>

          <View style={styles.inlineStats}>
            <View style={styles.inlineStat}>
              <Text style={styles.statVal}>{shop.waitingCount ?? 0}</Text>
              <Text style={styles.statLbl}>waiting</Text>
            </View>
            <View style={styles.statPipe} />
            <View style={styles.inlineStat}>
              <Text style={styles.statVal}>{shop.avgServiceMins}m</Text>
              <Text style={styles.statLbl}>per slot</Text>
            </View>
            <View style={styles.statPipe} />
            <View style={styles.inlineStat}>
              <Text style={[styles.statVal, { color: colors.emerald }]}>
                ₹{shop.depositAmount}
              </Text>
              <Text style={styles.statLbl}>refundable</Text>
            </View>
          </View>

          {/* Distance + Free Open in Maps Action */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, gap: 10 }}>
            <Text style={{ color: colors.muted, fontSize: 12.5, fontWeight: '600', flex: 1 }}>
              {shop.distanceKm !== null && shop.distanceKm !== undefined
                ? `◎ ${shop.distanceKm < 1 ? `${Math.round(shop.distanceKm * 1000)}m` : `${shop.distanceKm.toFixed(1)} km`} away · ~${shop.walkMins || 5} min walk`
                : '◎ View exact shop directions'}
            </Text>
            <TouchableOpacity
              onPress={openInMaps}
              activeOpacity={0.78}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: colors.borderStrong,
                backgroundColor: colors.surface,
              }}
            >
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                Open in Maps ↗
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {message ? <Text style={styles.bannerOk}>{message}</Text> : null}
        {error ? <Text style={styles.bannerErr}>{error}</Text> : null}

        {/* Active Live Token (Open Accent Band — Zero Heavy Card) */}
        {activeToken ? (
          <View style={styles.liveBand}>
            <View style={styles.liveBandTop}>
              <View>
                <Text style={styles.microLabel}>
                  {activeToken.status === 'CALLED' ? 'CALLED TO COUNTER' : 'YOUR LIVE TOKEN'}
                </Text>
                <Text style={styles.bigToken}>#{activeToken.tokenNumber}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.microLabel}>
                  {activeToken.status === 'CALLED' ? 'GRACE LEFT' : 'EST. WAIT'}
                </Text>
                <Text style={styles.bigTimer}>
                  {mins}:{secs}
                </Text>
              </View>
            </View>

            <View style={styles.stepper}>
              {STEPS.map((label, i) => {
                const active = i <= stepIndex;
                return (
                  <View key={label} style={styles.stepCol}>
                    <View style={[styles.stepBar, active && styles.stepBarOn]} />
                    <Text style={[styles.stepText, active && styles.stepTextOn]}>
                      {label}
                    </Text>
                  </View>
                );
              })}
            </View>

            <Text style={styles.liveFoot}>
              {activeToken.status === 'CALLED'
                ? `Head to ${activeToken.counterLabel || 'Counter 1'} before the grace timer expires.`
                : `Position #${activeToken.position} · ${getLeaveCue({ estimatedWaitMins: activeToken.estimatedWaitMins }).text} · ₹${shop.depositAmount} refunded.`}
            </Text>

            {/* Animated Grace Progress Bar when Called */}
            {activeToken.status === 'CALLED' ? (
              <View style={{ height: 5, borderRadius: 99, backgroundColor: colors.borderStrong, marginTop: 10, overflow: 'hidden' }}>
                <View
                  style={{
                    height: '100%',
                    width: `${gracePct}%`,
                    borderRadius: 99,
                    backgroundColor: countdownSecs < 90 ? colors.danger : colors.vermilion,
                  }}
                />
              </View>
            ) : null}

            <TouchableOpacity
              onPress={shareTokenPass}
              activeOpacity={0.78}
              style={{
                marginTop: 10,
                alignSelf: 'flex-start',
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: colors.borderStrong,
                backgroundColor: colors.surface,
              }}
            >
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                Share Pass ↗
              </Text>
            </TouchableOpacity>

            {activeToken.status === 'WAITING' ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={async () => {
                  tapMedium();
                  try {
                    const { data } = await api.post(`/api/tokens/${activeToken.id}/cancel`);
                    notifySuccess();
                    setMessage(data.message);
                    if (data.walletBalance !== undefined) {
                      onUserUpdate({ ...user, walletBalance: data.walletBalance });
                    }
                    setActiveToken(null);
                    setCountdownSecs(0);
                    if (onTokensChanged) onTokensChanged();
                  } catch (err) {
                    setError(err.response?.data?.error || 'Could not cancel token');
                  }
                }}
                style={{
                  marginTop: 8,
                  alignSelf: 'flex-start',
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: colors.dangerBorder,
                  backgroundColor: colors.dangerSoft,
                }}
              >
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>
                  Cancel &amp; Refund ₹{shop.depositAmount}
                </Text>
              </TouchableOpacity>
            ) : null}

            {activeToken.status === 'CALLED' && !activeToken.graceExtended ? (
              <TouchableOpacity
                style={styles.extendBtn}
                activeOpacity={0.85}
                onPress={async () => {
                  tapMedium();
                  try {
                    const { data } = await api.post(`/api/tokens/${activeToken.id}/extend`);
                    notifySuccess();
                    setMessage(data.message);
                    await fetchMyToken();
                  } catch (err) {
                    setError(err.response?.data?.error || 'Could not extend timer');
                  }
                }}
              >
                <Text style={styles.extendBtnText}>+3 min (Running late)</Text>
              </TouchableOpacity>
            ) : null}
            {activeToken.items?.length > 0 ? (
              <Text style={[styles.liveFoot, { color: colors.text, marginTop: 6, fontWeight: '600' }]}>
                Order: {activeToken.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
              </Text>
            ) : null}

            {activeToken.qrPayload ? (
              <View style={styles.qrWrap}>
                <View style={styles.qrBox}>
                  <QRCode value={activeToken.qrPayload} size={132} />
                </View>
                <Text style={styles.qrHint}>Show this QR at the counter to check in &amp; refund ₹{shop.depositAmount}</Text>
                <Text style={styles.qrCodeText}>{activeToken.qrPayload}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Services Menu (Flat Hairline Rows — Zero Nested Boxes) */}
        {services.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Menu</Text>
              <Text style={styles.sectionHint}>
                {selectedTotals.count > 0
                  ? `${selectedTotals.count} added · Est. ₹${selectedTotals.price}`
                  : `${services.length} options`}
              </Text>
            </View>

            {services.length > 4 ? (
              <TouchableOpacity
                style={styles.menuSearch}
                activeOpacity={0.75}
                onPress={() => setMenuModalOpen(true)}
              >
                <Text style={{ color: colors.muted, fontSize: 13.5 }}>
                  ⌕  Search all {services.length} options...
                </Text>
              </TouchableOpacity>
            ) : null}

            {visibleServices.map((svc, idx) => {
              const qty = cart[svc.name] || 0;
              const isLast = idx === visibleServices.length - 1 && hiddenMenuCount === 0;
              return (
                <View
                  key={svc.raw}
                  style={[styles.menuRow, isLast && { borderBottomWidth: 0 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuName, qty > 0 && { color: colors.text }]}>
                      {svc.name}
                    </Text>
                    <Text style={styles.menuMeta}>
                      {svc.price !== null ? `₹${svc.price}` : 'Quote'}
                      {svc.mins ? ` · ${svc.mins} mins` : ''}
                    </Text>
                  </View>

                  {qty === 0 ? (
                    <TouchableOpacity
                      style={styles.addBtn}
                      activeOpacity={0.8}
                      onPress={() => changeQty(svc.name, 1)}
                    >
                      <Text style={styles.addBtnText}>Add +</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.stepperCtrl}>
                      <TouchableOpacity
                        style={styles.stepAct}
                        onPress={() => changeQty(svc.name, -1)}
                      >
                        <Text style={styles.stepActText}>−</Text>
                      </TouchableOpacity>
                      <Text style={styles.stepQty}>{qty}</Text>
                      <TouchableOpacity
                        style={styles.stepAct}
                        onPress={() => changeQty(svc.name, 1)}
                      >
                        <Text style={styles.stepActText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}

            {services.length > MENU_PREVIEW_LIMIT ? (
              <TouchableOpacity
                style={styles.showMoreBtn}
                activeOpacity={0.75}
                onPress={() => setMenuModalOpen(true)}
              >
                <Text style={styles.showMoreText}>
                  Show all {services.length} options (+{hiddenMenuCount} more) →
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Peak Hours Chart (Directly on Canvas) */}
        {chartBars.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Wait Trends</Text>
              {activeBar ? (
                <Text style={styles.barReadout}>
                  {activeBar.label} · {activeBar.avgWaitMinutes}m · {activeBar.totalServed} served
                </Text>
              ) : null}
            </View>

            <View style={styles.chartStage}>
              {chartBars.map((bar, idx) => {
                const selected = activeBar?.hourBucket === bar.hourBucket;
                return (
                  <TouchableOpacity
                    key={bar.hourBucket}
                    style={styles.chartCol}
                    activeOpacity={0.75}
                    onPress={() => setSelectedBarIdx(idx)}
                  >
                    <Text
                      style={[
                        styles.chartVal,
                        selected && { color: colors.vermilion, fontWeight: '800' },
                      ]}
                    >
                      {bar.avgWaitMinutes}m
                    </Text>
                    <View style={styles.chartWell}>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: `${bar.pct}%`,
                            backgroundColor: selected
                              ? colors.vermilion
                              : colors.borderStrong,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.chartLbl,
                        selected && { color: colors.text, fontWeight: '700' },
                      ]}
                    >
                      {bar.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {/* Smart Best Time to Visit Insight */}
            {bestHour ? (
              <View
                style={{
                  marginTop: 14,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingVertical: 9,
                  paddingHorizontal: 12,
                  borderRadius: 10,
                  backgroundColor: colors.emeraldSoft,
                  borderLeftWidth: 3,
                  borderLeftColor: colors.emerald,
                }}
              >
                <Text style={{ color: colors.emerald, fontSize: 12.5, fontWeight: '700', flex: 1 }}>
                  Best time to visit: {bestHour.label} (~{bestHour.avgWaitMinutes}m avg wait)
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Quick Shop Rating Row */}
        <View style={[styles.section, { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Rate this shop</Text>
            {shop.avgRating ? (
              <Text style={{ color: colors.amber, fontSize: 12.5, fontWeight: '800' }}>
                ★ {shop.avgRating} ({shop.reviewCount || 1})
              </Text>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity
                key={star}
                activeOpacity={0.75}
                onPress={async () => {
                  tapLight();
                  setRatingVal(star);
                  try {
                    await api.post(`/api/shops/${shop.id}/reviews`, { rating: star });
                    notifySuccess();
                    setRatingMsg(`Thanks! You rated ${star}★`);
                  } catch (err) {
                    setRatingMsg(err.response?.data?.error || 'Could not save rating');
                  }
                }}
              >
                <Text style={{ fontSize: 26, color: star <= ratingVal ? colors.amber : colors.borderStrong }}>
                  ★
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {ratingMsg ? (
            <Text style={{ color: colors.emerald, fontSize: 12, fontWeight: '600', marginTop: 6 }}>
              {ratingMsg}
            </Text>
          ) : null}
        </View>

        {/* Rules & Timings (Minimal Disclosure Row) */}
        {shop.servicesAndPolicy ? (
          <View style={[styles.section, { borderBottomWidth: 0 }]}>
            <TouchableOpacity
              style={styles.disclosureRow}
              activeOpacity={0.75}
              onPress={() => setShowPolicy((p) => !p)}
            >
              <Text style={styles.sectionTitle}>Timings &amp; Late Policy</Text>
              <Text style={styles.disclosureIcon}>{showPolicy ? '−' : '+'}</Text>
            </TouchableOpacity>
            {showPolicy ? (
              <Text style={styles.policyText}>{shop.servicesAndPolicy}</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* Sticky Bottom Action Bar (Always reachable above Android Nav Bar) */}
      {!activeToken ? (
        <View style={styles.stickyBar}>
          <View>
            <Text style={styles.stickyPrice}>
              {selectedTotals.count > 0 ? `Est. ₹${selectedTotals.price}` : `₹${shop.depositAmount} hold`}
            </Text>
            <Text style={styles.stickySub}>
              {selectedTotals.mins > 0
                ? `~${selectedTotals.mins} mins · ₹${shop.depositAmount} refundable`
                : `Wallet: ₹${Number(user.walletBalance).toFixed(0)}`}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.stickyCta}
            activeOpacity={0.9}
            disabled={booking}
            onPress={() => setConfirmOpen(true)}
          >
            {booking ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.stickyCtaText}>Book Token</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Full-Screen Dedicated Menu Page Modal */}
      <Modal
        visible={menuModalOpen}
        animationType="slide"
        onRequestClose={() => setMenuModalOpen(false)}
      >
        <View style={styles.fullMenuRoot}>
          <View style={styles.fullMenuHeader}>
            <TouchableOpacity
              onPress={() => setMenuModalOpen(false)}
              style={styles.backBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.backGlyph}>←</Text>
              <Text style={styles.backLabel}>Back</Text>
            </TouchableOpacity>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.fullMenuTitle}>Full Menu</Text>
              <Text style={styles.fullMenuSub}>{shop.name}</Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
            <TextInput
              style={styles.menuSearch}
              value={menuSearch}
              onChangeText={setMenuSearch}
              placeholder={`Search all ${services.length} options...`}
              placeholderTextColor="#64748b"
            />
          </View>

          <ScrollView
            style={{ flex: 1, paddingHorizontal: 20 }}
            contentContainerStyle={{ paddingBottom: SAFE_BOTTOM + 90 }}
            keyboardShouldPersistTaps="handled"
          >
            {filteredServices.map((svc, idx) => {
              const qty = cart[svc.name] || 0;
              const isLast = idx === filteredServices.length - 1;
              return (
                <View
                  key={`full-${svc.raw}`}
                  style={[styles.menuRow, isLast && { borderBottomWidth: 0 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuName, qty > 0 && { color: colors.text }]}>
                      {svc.name}
                    </Text>
                    <Text style={styles.menuMeta}>
                      {svc.price !== null ? `₹${svc.price}` : 'Quote'}
                      {svc.mins ? ` · ${svc.mins} mins` : ''}
                    </Text>
                  </View>

                  {qty === 0 ? (
                    <TouchableOpacity
                      style={styles.addBtn}
                      activeOpacity={0.8}
                      onPress={() => changeQty(svc.name, 1)}
                    >
                      <Text style={styles.addBtnText}>Add +</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.stepperCtrl}>
                      <TouchableOpacity
                        style={styles.stepAct}
                        onPress={() => changeQty(svc.name, -1)}
                      >
                        <Text style={styles.stepActText}>−</Text>
                      </TouchableOpacity>
                      <Text style={styles.stepQty}>{qty}</Text>
                      <TouchableOpacity
                        style={styles.stepAct}
                        onPress={() => changeQty(svc.name, 1)}
                      >
                        <Text style={styles.stepActText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
            {filteredServices.length === 0 ? (
              <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 36 }}>
                No matching items found.
              </Text>
            ) : null}
          </ScrollView>

          <View style={styles.stickyBar}>
            <View>
              <Text style={styles.stickyPrice}>
                {selectedTotals.count > 0
                  ? `${selectedTotals.count} selected · ₹${selectedTotals.price}`
                  : `${services.length} menu options`}
              </Text>
              <Text style={styles.stickySub}>
                {selectedTotals.mins > 0
                  ? `Est. ~${selectedTotals.mins} mins total`
                  : 'Tap Add + to estimate your visit'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.stickyCta}
              activeOpacity={0.9}
              onPress={() => setMenuModalOpen(false)}
            >
              <Text style={styles.stickyCtaText}>Done →</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Compact Ask AI Bottom Sheet Modal */}
      <Modal
        visible={aiOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAiOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.aiSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.aiSheetHead}>
              <View>
                <Text style={styles.sheetTitle}>Ask {shop.name}</Text>
                <Text style={styles.sheetSub}>Answers from live queue &amp; menu</Text>
              </View>
              <TouchableOpacity onPress={() => setAiOpen(false)} style={styles.closeBtn}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, marginBottom: 10 }}
              contentContainerStyle={{ gap: 8 }}
            >
              {QUICK_PROMPTS.map((prompt) => (
                <TouchableOpacity
                  key={prompt}
                  style={styles.promptChip}
                  onPress={() => askRag(prompt)}
                >
                  <Text style={styles.promptText}>{prompt}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <ScrollView
              style={styles.aiMessages}
              contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
              keyboardShouldPersistTaps="handled"
            >
              {chat.map((msg, i) => (
                <View
                  key={`${msg.role}-${i}`}
                  style={[
                    styles.bubble,
                    msg.role === 'user' ? styles.userBubble : styles.aiBubble,
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      msg.role === 'user' && { color: '#fff', fontWeight: '600' },
                    ]}
                  >
                    {msg.text}
                  </Text>
                  {msg.source ? <Text style={styles.sourceTag}>{msg.source}</Text> : null}
                </View>
              ))}
              {asking ? (
                <View style={[styles.bubble, styles.aiBubble]}>
                  <ActivityIndicator size="small" color={colors.vermilion} />
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.aiInputRow}>
              <TextInput
                style={styles.aiInput}
                value={question}
                onChangeText={setQuestion}
                placeholder="Ask pricing, timings, wait..."
                placeholderTextColor={colors.muted}
                onSubmitEditing={() => askRag()}
              />
              <TouchableOpacity
                style={styles.sendBtn}
                disabled={asking}
                onPress={() => askRag()}
              >
                <Text style={styles.sendBtnText}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Confirm Token Hold Receipt Sheet */}
      <Modal
        visible={confirmOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.confirmSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Confirm Hold</Text>
            <Text style={styles.sheetSub}>{shop.name}</Text>

            <Text style={[styles.confirmKey, { marginTop: 14, marginBottom: 8 }]}>
              Arrival slot
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, marginBottom: 4 }}
            >
              {['Now', '+30 min', '+1 hr', '6:00 PM – 6:30 PM'].map((slot) => {
                const on = selectedSlot === slot;
                return (
                  <TouchableOpacity
                    key={slot}
                    onPress={() => {
                      tapLight();
                      setSelectedSlot(slot);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: on ? colors.vermilion : colors.borderStrong,
                      backgroundColor: on ? colors.vermilionSoft : 'transparent',
                    }}
                  >
                    <Text
                      style={{
                        color: on ? colors.vermilion : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: on ? '800' : '600',
                      }}
                    >
                      {slot}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.confirmRows}>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmKey}>Refundable deposit</Text>
                <Text style={styles.confirmVal}>₹{Number(shop.depositAmount).toFixed(2)}</Text>
              </View>
              {selectedTotals.count > 0 ? (
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmKey}>Menu estimate ({selectedTotals.count})</Text>
                  <Text style={styles.confirmVal}>₹{selectedTotals.price}</Text>
                </View>
              ) : null}
              <View style={styles.confirmRow}>
                <Text style={styles.confirmKey}>Wallet after hold</Text>
                <Text style={[styles.confirmVal, { color: colors.emerald }]}>
                  ₹{projectedBalance}
                </Text>
              </View>
              <View style={[styles.confirmRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.confirmKey}>Grace timer on call</Text>
                <Text style={styles.confirmVal}>5 minutes</Text>
              </View>
            </View>

            <Text style={styles.idempLine}>
              Idempotency: {idempotencyKeyRef.current.slice(0, 26)}…
            </Text>

            <TouchableOpacity style={styles.confirmCta} onPress={handleConfirmBook}>
              <Text style={styles.stickyCtaText}>
                Hold ₹{shop.depositAmount} &amp; Book Token
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelLink} onPress={() => setConfirmOpen(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  /* Flat Header */
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: SAFE_TOP,
    paddingBottom: 12,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  backGlyph: {
    color: colors.text,
    fontSize: 18,
    lineHeight: 20,
    fontWeight: '700',
    includeFontPadding: false,
    marginTop: -1,
  },
  backLabel: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    includeFontPadding: false,
  },
  aiTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
  },
  aiTriggerDot: { color: colors.vermilion, fontSize: 12, fontWeight: '800' },
  aiTriggerText: { color: colors.text, fontSize: 12.5, fontWeight: '700' },

  scroll: { flex: 1, paddingHorizontal: 20 },
  coverImg: {
    width: '100%',
    height: 168,
    borderRadius: 16,
    marginBottom: 14,
  },

  /* Open Hero */
  heroSection: {
    paddingTop: 6,
    paddingBottom: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 },
  statusDot: { width: 7, height: 7, borderRadius: 999 },
  statusLineText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  shopTitle: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '900',
    lineHeight: 34,
    letterSpacing: -0.9,
  },
  inlineStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 18,
  },
  inlineStat: { gap: 1 },
  statVal: { color: colors.text, fontSize: 19, fontWeight: '800' },
  statLbl: { color: colors.muted, fontSize: 11.5 },
  statPipe: { width: 1, height: 24, backgroundColor: colors.border },

  bannerOk: { color: colors.emerald, fontSize: 13, fontWeight: '600', paddingTop: 14 },
  bannerErr: { color: colors.danger, fontSize: 13, fontWeight: '600', paddingTop: 14 },

  /* Open Live Token Band */
  liveBand: {
    paddingVertical: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  liveBandTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  microLabel: { color: colors.vermilion, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  bigToken: { color: colors.vermilion, fontSize: 54, fontWeight: '900', letterSpacing: -2, lineHeight: 58 },
  bigTimer: { color: colors.text, fontSize: 28, fontWeight: '800', marginTop: 2 },
  stepper: { flexDirection: 'row', gap: 6, marginTop: 14, marginBottom: 12 },
  stepCol: { flex: 1, gap: 6 },
  stepBar: { height: 3, backgroundColor: colors.borderStrong, borderRadius: 99 },
  stepBarOn: { backgroundColor: colors.vermilion },
  stepText: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  stepTextOn: { color: colors.text, fontWeight: '700' },
  liveFoot: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  extendBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    backgroundColor: colors.vermilionSoft,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  extendBtnText: { color: colors.vermilion, fontSize: 13, fontWeight: '800' },
  qrWrap: { marginTop: 18, alignItems: 'center', gap: 8 },
  qrBox: { backgroundColor: '#fff', padding: 12, borderRadius: 12 },
  qrHint: { color: colors.muted, fontSize: 11.5, textAlign: 'center' },
  qrCodeText: { color: colors.muted, fontSize: 9.5, textAlign: 'center' },

  /* Flat Hairline Sections */
  section: {
    paddingVertical: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 14,
  },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  sectionHint: { color: colors.muted, fontSize: 12, fontWeight: '600' },

  menuSearch: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: colors.text,
    fontSize: 13.5,
    marginBottom: 8,
  },
  addBtn: {
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    backgroundColor: colors.vermilionSoft,
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  addBtnText: { color: colors.vermilion, fontSize: 12.5, fontWeight: '800' },
  stepperCtrl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.vermilion,
    borderRadius: 9,
    overflow: 'hidden',
  },
  stepAct: { paddingHorizontal: 11, paddingVertical: 5 },
  stepActText: { color: '#fff', fontSize: 15, fontWeight: '900', includeFontPadding: false },
  stepQty: { color: '#fff', fontSize: 13, fontWeight: '800', minWidth: 18, textAlign: 'center' },
  showMoreBtn: {
    marginTop: 8,
    paddingVertical: 11,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  showMoreText: {
    color: colors.vermilion,
    fontSize: 13,
    fontWeight: '700',
  },
  fullMenuRoot: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: SAFE_TOP,
  },
  fullMenuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  fullMenuTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  fullMenuSub: {
    color: colors.muted,
    fontSize: 12,
  },
  /* Menu Rows (Zero Box Clutter) */
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tick: {
    width: 19,
    height: 19,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: { backgroundColor: colors.vermilion, borderColor: colors.vermilion },
  tickMark: { color: '#fff', fontSize: 11, fontWeight: '900' },
  menuName: { color: colors.textSecondary, fontSize: 15, fontWeight: '600' },
  menuMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  menuPrice: { color: colors.text, fontSize: 15, fontWeight: '800' },

  /* Open Peak-Hour Chart */
  barReadout: { color: colors.vermilion, fontSize: 12, fontWeight: '700' },
  chartStage: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingTop: 4 },
  chartCol: { flex: 1, alignItems: 'center', gap: 6 },
  chartVal: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  chartWell: { width: '100%', maxWidth: 34, height: 84, justifyContent: 'flex-end' },
  chartBar: { width: '100%', borderRadius: 4, minHeight: 8 },
  chartLbl: { color: colors.muted, fontSize: 11, fontWeight: '600' },

  /* Disclosure */
  disclosureRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  disclosureIcon: { color: colors.muted, fontSize: 22, fontWeight: '400' },
  policyText: { color: colors.muted, fontSize: 13.5, lineHeight: 21, marginTop: 10 },

  /* Sticky Bottom Bar */
  stickyBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: SAFE_BOTTOM + 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  stickyPrice: { color: colors.text, fontSize: 18, fontWeight: '800' },
  stickySub: { color: colors.muted, fontSize: 11.5, marginTop: 1 },
  stickyCta: {
    backgroundColor: colors.vermilion,
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 12,
  },
  stickyCtaText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },

  /* Bottom Sheets */
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end', alignItems: 'center' },
  aiSheet: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '78%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: SAFE_BOTTOM + 14,
  },
  confirmSheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: SAFE_BOTTOM + 14,
  },
  sheetHandle: { width: 38, height: 4, borderRadius: 99, backgroundColor: colors.borderStrong, alignSelf: 'center', marginBottom: 14 },
  aiSheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  sheetTitle: { color: colors.text, fontSize: 19, fontWeight: '800' },
  sheetSub: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  closeBtn: { padding: 6 },
  closeText: { color: colors.muted, fontSize: 17, fontWeight: '700' },

  promptChip: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  promptText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  aiMessages: { maxHeight: 240, marginBottom: 12 },
  bubble: { borderRadius: 14, padding: 11, maxWidth: '88%' },
  userBubble: { backgroundColor: colors.vermilion, alignSelf: 'flex-end' },
  aiBubble: { backgroundColor: colors.surface, alignSelf: 'flex-start' },
  bubbleText: { color: colors.textSecondary, fontSize: 13.5, lineHeight: 19 },
  sourceTag: { color: colors.muted, fontSize: 10, marginTop: 4 },
  aiInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  aiInput: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  sendBtn: { backgroundColor: colors.vermilion, borderRadius: 10, paddingHorizontal: 15, paddingVertical: 11 },
  sendBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },

  confirmRows: { marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  confirmKey: { color: colors.muted, fontSize: 13.5 },
  confirmVal: { color: colors.text, fontSize: 13.5, fontWeight: '700' },
  idempLine: { color: colors.muted, fontSize: 10.5, textAlign: 'center', marginVertical: 12 },
  confirmCta: { backgroundColor: colors.vermilion, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  cancelLink: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
