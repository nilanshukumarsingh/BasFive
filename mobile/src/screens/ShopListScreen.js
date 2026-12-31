import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { api } from '../api';
import ShopCard from '../components/ShopCard';
import { SkeletonList } from '../components/Skeleton';
import { useAppTheme } from '../context/ThemeContext';
import { getShopImage } from '../utils/shopImages';
import { haversineKm } from '../utils/eta';
import { SAFE_TOP } from '../theme';

const CATEGORIES = ['All', 'Saved', 'Salon', 'Clinic', 'Canteen', 'Repair'];
const FAV_KEY = 'basfive_favorite_shops';

export default function ShopListScreen({ user, activeTokens = [], onSelectShop }) {
  const { mode, palette, toggleTheme } = useAppTheme();
  const colors = palette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [shops, setShops] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sortBy, setSortBy] = useState('wait'); // 'wait' | 'nearest' | 'name'
  const [coords, setCoords] = useState(null);
  const [locationLabel, setLocationLabel] = useState('Tap to set GPS location');
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const featScrollRef = useRef(null);
  const featIdxRef = useRef(0);

  // Smooth auto-glide across featured shop cards
  useEffect(() => {
    if (shops.length < 2) return;
    const id = setInterval(() => {
      featIdxRef.current = (featIdxRef.current + 1) % shops.length;
      featScrollRef.current?.scrollTo({
        x: featIdxRef.current * 186,
        animated: true,
      });
    }, 3200);
    return () => clearInterval(id);
  }, [shops.length]);

  const loadShops = useCallback(async () => {
    try {
      const { data } = await api.get('/api/shops');
      setShops(data.shops || []);
    } catch (err) {
      console.warn('Failed to load shops:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(FAV_KEY).then((raw) => {
      if (raw) {
        try {
          setFavorites(JSON.parse(raw));
        } catch {
          // Ignore malformed cache
        }
      }
    });
    loadShops();
  }, [loadShops]);

  // 100% free GPS + OpenStreetMap reverse geocoding (zero paid API key needed)
  const requestUserLocation = useCallback(async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocationLabel('Location denied — tap to retry');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;
      setCoords({ lat: latitude, lng: longitude });
      setSortBy('nearest');

      // Best-effort free neighborhood lookup
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`,
          { headers: { 'User-Agent': 'BasFiveApp/1.0' } }
        );
        if (res.ok) {
          const info = await res.json();
          const addr = info.address || {};
          const place =
            addr.suburb ||
            addr.neighbourhood ||
            addr.city_district ||
            addr.city ||
            addr.town ||
            'Near you';
          setLocationLabel(place);
        } else {
          setLocationLabel('Live GPS active');
        }
      } catch {
        setLocationLabel('Live GPS active');
      }
    } catch {
      setLocationLabel('Could not fetch GPS — retry');
    } finally {
      setLocating(false);
    }
  }, []);

  const toggleFavorite = useCallback((shopId) => {
    setFavorites((prev) => {
      const next = prev.includes(shopId)
        ? prev.filter((id) => id !== shopId)
        : [...prev, shopId];
      AsyncStorage.setItem(FAV_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  // Attach Haversine distance & walk minutes when GPS coords are available
  const enrichedShops = useMemo(() => {
    return shops.map((shop) => {
      if (coords && shop.lat !== null && shop.lng !== null) {
        const km = haversineKm(coords.lat, coords.lng, shop.lat, shop.lng);
        const walkMins = Math.max(1, Math.round((km * 1000) / 80));
        return { ...shop, distanceKm: km, walkMins };
      }
      return { ...shop, distanceKm: null, walkMins: null };
    });
  }, [shops, coords]);

  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matches = enrichedShops.filter((shop) => {
      if (category === 'Saved' && !favorites.includes(shop.id)) return false;
      if (
        category !== 'All' &&
        category !== 'Saved' &&
        shop.category.toLowerCase() !== category.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        shop.name.toLowerCase().includes(q) ||
        shop.category.toLowerCase().includes(q) ||
        shop.servicesAndPolicy.toLowerCase().includes(q)
      );
    });

    return [...matches].sort((a, b) => {
      if (category === 'All') {
        const fa = favorites.includes(a.id) ? 0 : 1;
        const fb = favorites.includes(b.id) ? 0 : 1;
        if (fa !== fb) return fa - fb;
      }
      if (sortBy === 'nearest' && a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      return a.estimatedWaitMins - b.estimatedWaitMins;
    });
  }, [enrichedShops, favorites, searchQuery, category, sortBy]);

  const handleSelectShop = useCallback(
    (shop) => {
      onSelectShop(shop);
    },
    [onSelectShop]
  );

  const renderItem = useCallback(
    ({ item }) => (
      <ShopCard
        shop={item}
        distanceKm={item.distanceKm}
        walkMins={item.walkMins}
        isFavorite={favorites.includes(item.id)}
        onToggleFavorite={toggleFavorite}
        onPress={handleSelectShop}
      />
    ),
    [favorites, toggleFavorite, handleSelectShop]
  );

  const liveToken = activeTokens[0] || null;
  const openCount = useMemo(() => shops.filter((s) => s.isOpen).length, [shops]);

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      {/* Top Location + Theme Toggle + Wallet Bar */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.locationBtn}
          activeOpacity={0.75}
          onPress={requestUserLocation}
        >
          <View style={[styles.locDot, { backgroundColor: palette.vermilion }]} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: palette.text }]}>
              Hi, {user.name.split(' ')[0]}
            </Text>
            <Text style={[styles.locText, { color: palette.vermilion }]} numberOfLines={1}>
              {locating ? 'Detecting location...' : locationLabel}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            style={[
              styles.themeBtn,
              { backgroundColor: palette.surface, borderColor: palette.borderStrong },
            ]}
            onPress={toggleTheme}
            accessibilityLabel="Toggle light or dark mode"
          >
            <Text style={{ fontSize: 15 }}>{mode === 'dark' ? '☀' : '☾'}</Text>
          </TouchableOpacity>
          <View
            style={[
              styles.walletPill,
              { backgroundColor: palette.emeraldSoft, borderColor: palette.emeraldBorder },
            ]}
          >
            <Text style={[styles.walletText, { color: palette.emerald }]}>
              ₹{Number(user.walletBalance).toFixed(0)}
            </Text>
          </View>
        </View>
      </View>

      {/* Live Token Strip */}
      {liveToken ? (
        <TouchableOpacity
          style={styles.liveBanner}
          activeOpacity={0.85}
          onPress={() =>
            onSelectShop({
              id: liveToken.shopId,
              name: liveToken.shopName,
              category: 'Shop',
              avgServiceMins: liveToken.avgServiceMins,
              depositAmount: liveToken.depositAmount,
            })
          }
        >
          <View style={styles.liveBannerLeft}>
            <View style={styles.pulseDot} />
            <View>
              <Text style={styles.liveBannerTitle}>
                Token #{liveToken.tokenNumber} · {liveToken.status}
              </Text>
              <Text style={styles.liveBannerSub}>
                {liveToken.shopName} · Pos #{liveToken.position}
              </Text>
            </View>
          </View>
          <Text style={styles.liveBannerArrow}>View →</Text>
        </TouchableOpacity>
      ) : null}

      {/* Minimal Search Input */}
      <TextInput
        style={[
          styles.search,
          { backgroundColor: palette.surface, borderColor: palette.border, color: palette.text },
        ]}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search salon, clinic, canteen, beard..."
        placeholderTextColor={palette.muted}
      />

      {/* Horizontal Category Filter Bar */}
      <View style={{ marginBottom: 10 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[
                styles.chip,
                { borderColor: palette.borderStrong },
                category === cat && {
                  backgroundColor: palette.vermilion,
                  borderColor: palette.vermilion,
                },
              ]}
              onPress={() => setCategory(cat)}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: category === cat ? '#fff' : palette.textSecondary },
                  category === cat && styles.chipTextActive,
                ]}
              >
                {cat === 'Saved' && favorites.length > 0
                  ? `♥ Saved (${favorites.length})`
                  : cat === 'Saved'
                  ? '♥ Saved'
                  : cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filteredShops}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{ paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {/* Featured Quick-Pick Strip (scrolls smoothly with the feed) */}
            {category === 'All' && !searchQuery.trim() && enrichedShops.length > 0 ? (
              <View style={{ marginBottom: 12 }}>
                <ScrollView
                  ref={featScrollRef}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 10, paddingRight: 8 }}
                >
                  {enrichedShops.map((s) => (
                    <TouchableOpacity
                      key={`feat-${s.id}`}
                      style={[
                        styles.featCard,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                      activeOpacity={0.85}
                      onPress={() => handleSelectShop(s)}
                    >
                      <Image
                        source={getShopImage(s.category)}
                        style={styles.featImg}
                        resizeMode="cover"
                      />
                      <View style={styles.featBody}>
                        <Text style={[styles.featTag, { color: palette.vermilion }]}>
                          {s.category.toUpperCase()}
                        </Text>
                        <Text style={[styles.featName, { color: palette.text }]} numberOfLines={1}>
                          {s.name}
                        </Text>
                        <Text style={[styles.featMeta, { color: palette.muted }]}>
                          ~{s.estimatedWaitMins}m wait · ₹{s.depositAmount}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {/* Sort & Open Count Hairline Row */}
            <View style={[styles.sortRow, { borderBottomColor: palette.border }]}>
              <Text style={[styles.resultCount, { color: palette.muted }]}>
                {openCount} open · {filteredShops.length} shown
              </Text>
              <View style={styles.sortBtns}>
                <TouchableOpacity onPress={() => setSortBy('wait')}>
                  <Text
                    style={[
                      styles.sortText,
                      sortBy === 'wait' && styles.sortTextActive,
                      { color: sortBy === 'wait' ? palette.vermilion : palette.muted },
                    ]}
                  >
                    Fastest
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.sortSep, { color: palette.muted }]}>·</Text>
                <TouchableOpacity
                  onPress={() => {
                    if (!coords) {
                      requestUserLocation();
                    } else {
                      setSortBy('nearest');
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.sortText,
                      sortBy === 'nearest' && styles.sortTextActive,
                      { color: sortBy === 'nearest' ? palette.vermilion : palette.muted },
                    ]}
                  >
                    Nearest
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.sortSep, { color: palette.muted }]}>·</Text>
                <TouchableOpacity onPress={() => setSortBy('name')}>
                  <Text
                    style={[
                      styles.sortText,
                      sortBy === 'name' && styles.sortTextActive,
                      { color: sortBy === 'name' ? palette.vermilion : palette.muted },
                    ]}
                  >
                    A–Z
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.vermilion}
            onRefresh={() => {
              setRefreshing(true);
              loadShops();
            }}
          />
        }
        ListEmptyComponent={
          loading ? (
            <SkeletonList count={5} showThumb />
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>
                {category === 'Saved' ? 'No saved shops yet' : 'No matching shops'}
              </Text>
              <Text style={styles.emptySub}>
                {category === 'Saved'
                  ? 'Tap ♡ on any shop to pin it here.'
                  : 'Try clearing filters or another keyword.'}
              </Text>
            </View>
          )
        }
      />
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, paddingTop: SAFE_TOP },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  locationBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  locDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: colors.vermilion,
  },
  greeting: { color: colors.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  locText: { color: colors.vermilion, fontSize: 12, fontWeight: '700', marginTop: 1 },
  walletPill: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  walletText: { color: colors.emerald, fontSize: 13, fontWeight: '800' },
  liveBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  liveBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pulseDot: { width: 8, height: 8, borderRadius: 999, backgroundColor: colors.vermilion },
  liveBannerTitle: { color: colors.text, fontSize: 13.5, fontWeight: '800' },
  liveBannerSub: { color: colors.textSecondary, fontSize: 11.5, marginTop: 1 },
  liveBannerArrow: { color: colors.vermilion, fontSize: 12.5, fontWeight: '800' },
  search: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14.5,
    marginBottom: 12,
  },
  chipRow: { gap: 8, paddingRight: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  chipActive: { backgroundColor: colors.vermilion, borderColor: colors.vermilion },
  chipText: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '600' },
  chipTextActive: { color: '#fff', fontWeight: '800' },
  sortRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  resultCount: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  sortBtns: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sortText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  sortTextActive: { color: colors.text, fontWeight: '800' },
  sortSep: { color: colors.muted },
  emptyBox: { paddingVertical: 40, alignItems: 'center' },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  emptySub: { color: colors.muted, fontSize: 12.5, marginTop: 4, textAlign: 'center' },
  themeBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featCard: {
    width: 176,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
  },
  featImg: {
    width: '100%',
    height: 88,
  },
  featBody: {
    padding: 10,
    gap: 2,
  },
  featTag: { color: colors.vermilion, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.9 },
  featName: { color: colors.text, fontSize: 13.5, fontWeight: '800' },
  featMeta: { color: colors.muted, fontSize: 11.5, fontWeight: '600' },
});
