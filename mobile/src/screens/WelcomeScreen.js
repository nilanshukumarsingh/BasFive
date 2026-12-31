import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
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
    key: 'queue',
    eyebrow: 'SKIP THE LINE',
    title: 'No more\n“bas 5 minute aur.”',
    body: 'See your exact turn from home or hostel — arrive right as you’re called.',
  },
  {
    key: 'timer',
    eyebrow: 'FAIR FOR EVERYONE',
    title: 'Hold with ₹20.\nRefund on arrival.',
    body: 'Every called customer gets a 5-minute window. No-shows auto-skip so the line stays fast.',
  },
  {
    key: 'chat',
    eyebrow: 'ASK BEFORE YOU GO',
    title: 'Prices & rules,\nanswered instantly.',
    body: 'Check service pricing, timings, and late policies from any shop before stepping out.',
  },
];

function QueueVisual({ pulseAnim }) {
  return (
    <View style={styles.visualCanvas}>
      <Text style={styles.visCaption}>LIVE LINE · FADE &amp; BLADE</Text>

      <View style={styles.lane}>
        <View style={[styles.laneRow, styles.laneDone]}>
          <View style={styles.dotDone} />
          <Text style={styles.laneNumDone}>#12</Text>
          <Text style={styles.laneLabelDone}>Checked in</Text>
          <Text style={styles.laneMetaDone}>✓</Text>
        </View>

        <View style={styles.laneRow}>
          <View style={styles.dotNext} />
          <Text style={styles.laneNum}>#13</Text>
          <Text style={styles.laneLabel}>In chair now</Text>
          <Text style={styles.laneMeta}>4m left</Text>
        </View>

        <Animated.View
          style={[
            styles.laneRow,
            styles.laneYou,
            { transform: [{ scale: pulseAnim }] },
          ]}
        >
          <View style={styles.dotYou} />
          <Text style={styles.laneNumYou}>#14</Text>
          <Text style={styles.laneLabelYou}>You · Next up</Text>
          <Text style={styles.laneMetaYou}>Leave now</Text>
        </Animated.View>

        <View style={[styles.laneRow, styles.laneFade]}>
          <View style={styles.dotWait} />
          <Text style={styles.laneNum}>#15</Text>
          <Text style={styles.laneLabel}>Waiting</Text>
          <Text style={styles.laneMeta}>~16m</Text>
        </View>
      </View>
    </View>
  );
}

function TimerVisual({ tickSecs }) {
  const mins = String(Math.floor(tickSecs / 60)).padStart(2, '0');
  const secs = String(tickSecs % 60).padStart(2, '0');

  return (
    <View style={styles.visualCanvas}>
      <Text style={styles.visCaption}>5-MINUTE FAIR GRACE RULE</Text>

      <View style={styles.dialOuter}>
        <View style={styles.dialInner}>
          <Text style={styles.dialDigits}>
            {mins}:{secs}
          </Text>
          <Text style={styles.dialSub}>AUTO-SKIP TIMER</Text>
        </View>
      </View>

      <View style={styles.flowRow}>
        <View style={styles.flowPill}>
          <Text style={styles.flowVal}>₹20</Text>
          <Text style={styles.flowLbl}>Hold</Text>
        </View>
        <Text style={styles.flowArrow}>→</Text>
        <View style={styles.flowPill}>
          <Text style={styles.flowVal}>5m</Text>
          <Text style={styles.flowLbl}>Arrive</Text>
        </View>
        <Text style={styles.flowArrow}>→</Text>
        <View style={[styles.flowPill, styles.flowPillDone]}>
          <Text style={[styles.flowVal, { color: colors.emerald }]}>+₹20</Text>
          <Text style={styles.flowLbl}>Refunded</Text>
        </View>
      </View>
    </View>
  );
}

function ChatVisual() {
  return (
    <View style={styles.visualCanvas}>
      <Text style={styles.visCaption}>SHOP ASSISTANT · LIVE INFO</Text>

      <View style={styles.chatPreview}>
        <View style={styles.bubbleUser}>
          <Text style={styles.bubbleUserText}>How much is beard styling?</Text>
        </View>

        <View style={styles.bubbleAi}>
          <Text style={styles.bubbleAiTag}>Fade &amp; Blade Studio</Text>
          <Text style={styles.bubbleAiText}>
            Beard Styling is ₹100 (10 mins). Haircut + Beard combo is ₹220.
          </Text>
        </View>

        <View style={styles.bubbleUser}>
          <Text style={styles.bubbleUserText}>What if I’m 5 mins late?</Text>
        </View>

        <View style={styles.bubbleAi}>
          <Text style={styles.bubbleAiText}>
            You have a 5-min grace window after being called before auto-skip.
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function WelcomeScreen({ onContinue }) {
  const [index, setIndex] = useState(0);
  const [tickSecs, setTickSecs] = useState(292);
  const scrollRef = useRef(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const { width: winWidth } = useWindowDimensions();
  const pageWidth = Math.min(winWidth, 420);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.025,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    const id = setInterval(() => {
      setTickSecs((prev) => (prev > 1 ? prev - 1 : 292));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const isLast = index === SLIDES.length - 1;

  const goToSlide = (nextIdx) => {
    setIndex(nextIdx);
    scrollRef.current?.scrollTo({ x: nextIdx * pageWidth, animated: true });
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

      {/* Swipeable Live UI Slides (Zero Static JPGs) */}
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        scrollEventThrottle={16}
        style={styles.carousel}
      >
        {SLIDES.map((slide) => (
          <View key={slide.key} style={[styles.slidePage, { width: pageWidth }]}>
            {slide.key === 'queue' ? (
              <QueueVisual pulseAnim={pulseAnim} />
            ) : slide.key === 'timer' ? (
              <TimerVisual tickSecs={tickSecs} />
            ) : (
              <ChatVisual />
            )}

            <View style={styles.copyBlock}>
              <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
              <Text style={styles.title}>{slide.title}</Text>
              <Text style={styles.body}>{slide.body}</Text>
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Pagination & Actions */}
      <View style={styles.bottomWrap}>
        <View style={styles.dotsRow}>
          {SLIDES.map((s, i) => (
            <TouchableOpacity
              key={s.key}
              onPress={() => goToSlide(i)}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>

        <TouchableOpacity
          style={styles.primaryBtn}
          activeOpacity={0.9}
          onPress={() => (isLast ? onContinue() : goToSlide(index + 1))}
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
  brandName: { color: colors.text, fontSize: 16.5, fontWeight: '800', letterSpacing: -0.3 },
  skipText: { color: colors.muted, fontSize: 14, fontWeight: '600' },

  carousel: { flex: 1 },
  slidePage: { paddingHorizontal: 24, justifyContent: 'space-between', paddingVertical: 14 },

  visualCanvas: {
    flex: 1,
    justifyContent: 'center',
    gap: 16,
  },
  visCaption: {
    color: colors.muted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.2,
  },

  /* Slide 1: Live Queue Lane */
  lane: { gap: 10 },
  laneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  laneDone: { opacity: 0.45 },
  laneFade: { opacity: 0.65 },
  laneYou: {
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilion,
  },
  dotDone: { width: 8, height: 8, borderRadius: 999, backgroundColor: colors.emerald },
  dotNext: { width: 8, height: 8, borderRadius: 999, backgroundColor: colors.textSecondary },
  dotYou: { width: 9, height: 9, borderRadius: 999, backgroundColor: colors.vermilion },
  dotWait: { width: 8, height: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.22)' },
  laneNumDone: { color: colors.muted, fontSize: 14, fontWeight: '800', width: 34 },
  laneNum: { color: colors.textSecondary, fontSize: 14, fontWeight: '800', width: 34 },
  laneNumYou: { color: colors.vermilion, fontSize: 15, fontWeight: '900', width: 34 },
  laneLabelDone: { flex: 1, color: colors.muted, fontSize: 14, fontWeight: '600' },
  laneLabel: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  laneLabelYou: { flex: 1, color: colors.text, fontSize: 14.5, fontWeight: '800' },
  laneMetaDone: { color: colors.emerald, fontSize: 13, fontWeight: '800' },
  laneMeta: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  laneMetaYou: { color: colors.vermilion, fontSize: 12, fontWeight: '800' },

  /* Slide 2: Live Countdown Dial + Flow */
  dialOuter: {
    width: 172,
    height: 172,
    borderRadius: 999,
    borderWidth: 5,
    borderColor: colors.vermilion,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(242,101,43,0.06)',
  },
  dialInner: {
    alignItems: 'center',
  },
  dialDigits: {
    color: colors.text,
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1.5,
  },
  dialSub: {
    color: colors.vermilion,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 2,
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  flowPill: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  flowPillDone: {
    backgroundColor: colors.emeraldSoft,
  },
  flowVal: { color: colors.text, fontSize: 16, fontWeight: '800' },
  flowLbl: { color: colors.muted, fontSize: 11, fontWeight: '600', marginTop: 1 },
  flowArrow: { color: colors.muted, fontSize: 14, fontWeight: '700' },

  /* Slide 3: Live Chat Preview */
  chatPreview: { gap: 10 },
  bubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: colors.vermilion,
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '82%',
  },
  bubbleUserText: { color: '#fff', fontSize: 13.5, fontWeight: '700' },
  bubbleAi: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '88%',
    gap: 3,
  },
  bubbleAiTag: { color: colors.vermilion, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  bubbleAiText: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },

  copyBlock: { paddingTop: 12, paddingBottom: 8 },
  eyebrow: { color: colors.vermilion, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  title: { color: colors.text, fontSize: 31, fontWeight: '800', lineHeight: 36, letterSpacing: -0.9 },
  body: { color: colors.muted, fontSize: 14.5, lineHeight: 22, marginTop: 8 },

  bottomWrap: { paddingHorizontal: 24, gap: 10 },
  dotsRow: { flexDirection: 'row', gap: 7, marginBottom: 6 },
  dot: { width: 7, height: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.2)' },
  dotActive: { width: 24, backgroundColor: colors.vermilion },
  primaryBtn: { backgroundColor: colors.vermilion, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryBtnText: { color: '#ffffff', fontSize: 15.5, fontWeight: '800' },
  secondaryBtn: { paddingVertical: 8, alignItems: 'center' },
  secondaryBtnText: { color: colors.textSecondary, fontSize: 13.5, fontWeight: '600' },
});
