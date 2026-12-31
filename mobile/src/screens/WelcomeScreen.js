import React, { useEffect, useState } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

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

  useEffect(() => {
    const id = setInterval(() => {
      setTickSecs((prev) => (prev > 1 ? prev - 1 : 282));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;
  const mins = String(Math.floor(tickSecs / 60)).padStart(2, '0');
  const secs = String(tickSecs % 60).padStart(2, '0');
  const pct = Math.max(12, Math.min(100, Math.round((tickSecs / 300) * 100)));

  const handlePrimary = () => {
    if (isLast) {
      onContinue();
    } else {
      setIndex((i) => i + 1);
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
        <TouchableOpacity onPress={onContinue} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      {/* Center Feature: Perforated Live Token Preview */}
      <View style={styles.ticketWrap}>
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
                {index === 0 ? `${mins}:${secs}` : slide.timer}
              </Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>

          <View style={styles.perforation} />
          <Text style={styles.ticketMeta}>{slide.meta}</Text>
        </View>
      </View>

      {/* Editorial Headline & Slide Copy */}
      <View style={styles.copyBlock}>
        <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.body}>{slide.body}</Text>
      </View>

      {/* Progress Dots */}
      <View style={styles.dotsRow}>
        {SLIDES.map((s, i) => (
          <TouchableOpacity
            key={s.eyebrow}
            onPress={() => setIndex(i)}
            style={[styles.dot, i === index && styles.dotActive]}
          />
        ))}
      </View>

      {/* Bottom Actions */}
      <View style={styles.ctaBlock}>
        <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.9} onPress={handlePrimary}>
          <Text style={styles.primaryBtnText}>
            {isLast ? 'Get Started' : 'Next'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtn} activeOpacity={0.85} onPress={onContinue}>
          <Text style={styles.secondaryBtnText}>I already have an account</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0d10',
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 10,
  },
  brandName: {
    color: '#f4f5f7',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  inTag: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  inTagText: {
    color: '#a1a8b8',
    fontSize: 10,
    fontWeight: '700',
  },
  skipText: {
    color: '#9ca3af',
    fontSize: 14,
    fontWeight: '600',
  },
  ticketWrap: {
    marginVertical: 14,
  },
  ticketCard: {
    backgroundColor: '#14161c',
    borderWidth: 1,
    borderColor: 'rgba(242, 101, 43, 0.38)',
    borderRadius: 22,
    padding: 20,
  },
  ticketTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  ticketShop: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '700',
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(242, 101, 43, 0.14)',
    borderColor: 'rgba(242, 101, 43, 0.38)',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: '#f2652b',
  },
  liveBadgeText: {
    color: '#ff8a5b',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  ticketMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  ticketNumber: {
    color: '#f2652b',
    fontSize: 54,
    fontWeight: '800',
    lineHeight: 56,
    letterSpacing: -2,
  },
  timerCol: {
    alignItems: 'flex-end',
    paddingBottom: 6,
  },
  timerLabel: {
    color: '#8b92a1',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  timerDigits: {
    color: '#f4f5f7',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2,
  },
  progressTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#f2652b',
  },
  perforation: {
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.12)',
    marginVertical: 14,
  },
  ticketMeta: {
    color: '#a1a8b8',
    fontSize: 13,
    fontWeight: '600',
  },
  copyBlock: {
    gap: 8,
  },
  eyebrow: {
    color: '#f2652b',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    color: '#f4f5f7',
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 36,
    letterSpacing: -1,
  },
  body: {
    color: '#9ca3af',
    fontSize: 14.5,
    lineHeight: 22,
    marginTop: 2,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 7,
    marginVertical: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  dotActive: {
    width: 24,
    backgroundColor: '#f2652b',
  },
  ctaBlock: {
    gap: 10,
  },
  primaryBtn: {
    backgroundColor: '#f2652b',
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
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#14161c',
  },
  secondaryBtnText: {
    color: '#d1d5db',
    fontSize: 14,
    fontWeight: '600',
  },
});
