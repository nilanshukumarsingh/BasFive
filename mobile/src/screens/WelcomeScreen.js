import React, { useRef, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors, SAFE_BOTTOM, SAFE_TOP } from '../theme';

const SLIDES = [
  {
    eyebrow: 'SKIP THE LINE',
    title: 'No more\n“bas 5 minute aur.”',
    body: 'Watch your exact turn from home or hostel — arrive right as you’re called.',
  },
  {
    eyebrow: 'FAIR FOR EVERYONE',
    title: 'Hold with ₹20.\nRefund on arrival.',
    body: 'Every called customer gets a 5-minute window. No-shows auto-skip so the line stays fast.',
  },
  {
    eyebrow: 'ASK BEFORE YOU GO',
    title: 'Prices & rules,\nanswered instantly.',
    body: 'Check service pricing, timings, and late policies from any shop before stepping out.',
  },
];

export default function WelcomeScreen({ onContinue }) {
  const [index, setIndex] = useState(0);
  const scrollRef = useRef(null);
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const pageWidth = Math.min(winWidth, 420);
  const artSize = Math.min(pageWidth * 0.72, Math.max(190, winHeight * 0.32));

  const isLast = index === SLIDES.length - 1;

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
    const nextIdx = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    if (nextIdx >= 0 && nextIdx < SLIDES.length) {
      setIndex(nextIdx);
    }
  };

  return (
    <View style={styles.container}>
      {/* Safe Top Bar */}
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.icon}
            resizeMode="cover"
          />
          <Text style={styles.brandName}>BasFive</Text>
        </View>
        <TouchableOpacity
          onPress={onContinue}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      {/* Frameless Editorial Hero Visual */}
      <View style={styles.artWrap}>
        <Image
          source={require('../../assets/onboarding-hero.jpg')}
          style={{ width: artSize, height: artSize }}
          resizeMode="contain"
        />
      </View>

      {/* Swipeable Text Slides */}
      <View style={styles.slidesWrap}>
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleScrollEnd}
          scrollEventThrottle={16}
        >
          {SLIDES.map((slide) => (
            <View key={slide.eyebrow} style={[styles.slidePage, { width: pageWidth }]}>
              <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
              <Text style={styles.title}>{slide.title}</Text>
              <Text style={styles.body}>{slide.body}</Text>
            </View>
          ))}
        </ScrollView>
      </View>

      {/* Pagination & Actions */}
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

        <TouchableOpacity
          style={styles.primaryBtn}
          activeOpacity={0.9}
          onPress={handlePrimary}
        >
          <Text style={styles.primaryBtnText}>
            {isLast ? 'Get Started' : 'Continue'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryBtn}
          activeOpacity={0.8}
          onPress={onContinue}
        >
          <Text style={styles.secondaryBtnText}>I already have an account</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: SAFE_TOP,
    paddingBottom: SAFE_BOTTOM,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingBottom: 6,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  icon: { width: 28, height: 28, borderRadius: 8 },
  brandName: {
    color: colors.text,
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  skipText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: '600',
  },
  artWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  slidesWrap: {
    marginBottom: 14,
  },
  slidePage: {
    paddingHorizontal: 24,
  },
  eyebrow: {
    color: colors.vermilion,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  title: {
    color: colors.text,
    fontSize: 31,
    fontWeight: '800',
    lineHeight: 36,
    letterSpacing: -0.9,
  },
  body: {
    color: colors.muted,
    fontSize: 14.5,
    lineHeight: 22,
    marginTop: 10,
  },
  bottomWrap: {
    paddingHorizontal: 24,
    gap: 10,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.vermilion,
  },
  primaryBtn: {
    backgroundColor: colors.vermilion,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '800',
  },
  secondaryBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: colors.textSecondary,
    fontSize: 13.5,
    fontWeight: '600',
  },
});
