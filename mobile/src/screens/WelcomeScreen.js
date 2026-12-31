import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors } from '../theme';

const SLIDES = [
  {
    eyebrow: 'SKIP THE WAIT',
    title: 'No more\n“bas 5 minute aur.”',
    body: 'See your exact queue position from your hostel, home, or desk — walk in only when your turn is next.',
    ticketNo: '#14',
    shop: 'Fade & Blade Studio',
    meta: 'Position #2 · Leave in ~10 mins',
    timer: '04:42',
    badge: 'LIVE',
  },
  {
    eyebrow: 'FAIR FOR EVERYONE',
    title: 'Hold with ₹20.\nRefund on arrival.',
    body: 'Once called, every customer gets a strict 5-minute grace window. No-shows auto-skip so the line never stalls.',
    ticketNo: '#15',
    shop: 'CityCare Dental & Clinic',
    meta: '₹20 refunded instantly on check-in',
    timer: '05:00',
    badge: 'AUTO-SKIP',
  },
  {
    eyebrow: 'ASK BEFORE YOU GO',
    title: 'Prices & rules,\nanswered instantly.',
    body: 'Ask any shop’s assistant about services, wait times, or late policies before stepping out of your room.',
    ticketNo: '#48',
    shop: 'Hostel Block C Canteen',
    meta: '“Paneer Roll is ₹70 · Counter 2”',
    timer: '02:18',
    badge: 'SHOP AI',
  },
];

export default function WelcomeScreen({ onContinue }) {
  const [index, setIndex] = useState(0);
  const [tickSecs, setTickSecs] = useState(282);
  const scrollRef = useRef(null);
  const { width: winWidth } = useWindowDimensions();
  // Match desktop web phone frame maxWidth (420) when viewed in a wide browser
  const pageWidth = Math.min(winWidth, 420);

  useEffect(() => {
    const id = setInterval(() => {
      setTickSecs((prev) => (prev > 1 ? prev - 1 : 282));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const isLast = index === SLIDES.length - 1;
  const mins = String(Math.floor(tickSecs / 60)).padStart(2, '0');
  const secs = String(tickSecs % 60).padStart(2, '0');
  const pct = Math.max(12, Math.min(100, Math.round((tickSecs / 300) * 100)));

  const goToSlide = (nextIdx) => {
    setIndex(nextIdx);
    scrollRef.current?.scrollTo({ x: nextIdx * pageWidth, animated: true });
  };

  const handlePrimary = () => {
    if (isLast) {
      onContinue();
    } else {
      goToSlide(index + 1);
    }
  };

  const handleScrollEnd = (e) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIdx = Math.round(offsetX / pageWidth);
    if (nextIdx >= 0 && nextIdx < SLIDES.length) {
      setIndex(nextIdx);
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Brand Header */}
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.icon}
            resizeMode="cover"
          />
          <Text style={styles.brandName}>BasFive</Text>
          <View style={styles.inTag}>
            <Text style={styles.inTagText}>IN</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={onContinue}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      {/* Swipeable Horizontal Carousel */}
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        scrollEventThrottle={16}
        style={styles.carousel}
        contentContainerStyle={{ alignItems: 'center' }}
      >
        {SLIDES.map((slide, i) => (
          <View key={slide.eyebrow} style={[styles.slidePage, { width: pageWidth }]}>
            {/* Perforated Live Token Preview */}
            <View style={styles.ticketCard}>
              <View style={styles.ticketTop}>
                <Text style={styles.ticketShop}>{slide.shop}</Text>
                <View style={styles.liveBadge}>
                  <View style={styles.liveDot} />
                  <Text style={styles.liveBadgeText}>{slide.badge}</Text>
                </View>
              </View>

              <View style={styles.ticketMainRow}>
                <Text style={styles.ticketNumber}>{slide.ticketNo}</Text>
                <View style={styles.timerCol}>
                  <Text style={styles.timerLabel}>GRACE TIMER</Text>
                  <Text style={styles.timerDigits}>
                    {i === 0 ? `${mins}:${secs}` : slide.timer}
                  </Text>
                </View>
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>

              <View style={styles.perforation} />
              <Text style={styles.ticketMeta}>{slide.meta}</Text>
            </View>

            {/* Editorial Headline & Slide Copy */}
            <View style={styles.copyBlock}>
              <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
              <Text style={styles.title}>{slide.title}</Text>
              <Text style={styles.body}>{slide.body}</Text>
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Bottom Controls */}
      <View style={styles.bottomWrap}>
        <View style={styles.dotsRow}>
          {SLIDES.map((s, i) => (
            <TouchableOpacity
              key={s.eyebrow}
              onPress={() => goToSlide(i)}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>

        <View style={styles.ctaBlock}>
          <TouchableOpacity
            style={styles.primaryBtn}
            activeOpacity={0.9}
            onPress={handlePrimary}
          >
            <Text style={styles.primaryBtnText}>
              {isLast ? 'Get Started' : 'Next'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            activeOpacity={0.85}
            onPress={onContinue}
          >
            <Text style={styles.secondaryBtnText}>I already have an account</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: 28,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 10 },
  brandName: { color: colors.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.4 },
  inTag: { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  inTagText: { color: '#a1a8b8', fontSize: 10, fontWeight: '700' },
  skipText: { color: '#9ca3af', fontSize: 14, fontWeight: '600' },
  carousel: { flex: 1 },
  slidePage: { paddingHorizontal: 22, justifyContent: 'center' },
  ticketCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.vermilionBorder,
    borderRadius: 22,
    padding: 20,
    marginBottom: 26,
  },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  ticketShop: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.vermilionSoft,
    borderColor: colors.vermilionBorder,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: { width: 6, height: 6, borderRadius: 999, backgroundColor: colors.vermilion },
  liveBadgeText: { color: '#ff8a5b', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  ticketMainRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  ticketNumber: { color: colors.vermilion, fontSize: 54, fontWeight: '800', lineHeight: 56, letterSpacing: -2 },
  timerCol: { alignItems: 'flex-end', paddingBottom: 6 },
  timerLabel: { color: colors.muted, fontSize: 9.5, fontWeight: '700', letterSpacing: 0.8 },
  timerDigits: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 2 },
  progressTrack: { height: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', marginTop: 14, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999, backgroundColor: colors.vermilion },
  perforation: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.12)', marginVertical: 14 },
  ticketMeta: { color: '#a1a8b8', fontSize: 13, fontWeight: '600' },
  copyBlock: { gap: 8 },
  eyebrow: { color: colors.vermilion, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', lineHeight: 36, letterSpacing: -1 },
  body: { color: '#9ca3af', fontSize: 14.5, lineHeight: 22, marginTop: 2 },
  bottomWrap: { paddingHorizontal: 22 },
  dotsRow: { flexDirection: 'row', gap: 7, marginBottom: 16 },
  dot: { width: 8, height: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
  dotActive: { width: 24, backgroundColor: colors.vermilion },
  ctaBlock: { gap: 10 },
  primaryBtn: { backgroundColor: colors.vermilion, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryBtnText: { color: '#ffffff', fontSize: 15.5, fontWeight: '800' },
  secondaryBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: colors.surface,
  },
  secondaryBtnText: { color: '#d1d5db', fontSize: 14, fontWeight: '600' },
});
