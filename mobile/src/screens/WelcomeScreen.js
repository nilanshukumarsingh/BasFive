import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { useAppTheme } from '../context/ThemeContext';
import { SAFE_BOTTOM, SAFE_TOP } from '../theme';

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

const QUEUE_TOKENS = Array.from({ length: 10 }, (_, idx) => ({
  num: `#${idx + 1}`,
  name: [
    'Aarav S.',
    'Priya V.',
    'Rohan M.',
    'Kabir N.',
    'Ananya I.',
    'Vikram R.',
    'Sneha P.',
    'Dev M.',
    'Neha J.',
    'Arjun G.',
  ][idx],
  note: idx % 3 === 0 ? 'Haircut' : idx % 3 === 1 ? 'Beard Trim' : 'Combo',
}));

const ROW_HEIGHT = 56;
const LOOP_ITEMS = [...QUEUE_TOKENS, ...QUEUE_TOKENS.slice(0, 4)];

function QueueVisual({ styles, colors }) {
  const scrollY = useRef(new Animated.Value(0)).current;
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setActiveIdx((prev) => {
        const next = prev + 1;
        if (next >= QUEUE_TOKENS.length) {
          // Animate smoothly to the duplicated #1 row, then snap back invisibly to 0
          Animated.timing(scrollY, {
            toValue: -(QUEUE_TOKENS.length * ROW_HEIGHT),
            duration: 550,
            useNativeDriver: true,
          }).start(() => {
            scrollY.setValue(0);
          });
          return 0;
        }
        Animated.timing(scrollY, {
          toValue: -(next * ROW_HEIGHT),
          duration: 550,
          useNativeDriver: true,
        }).start();
        return next;
      });
    }, 1100);

    return () => clearInterval(id);
  }, [scrollY]);

  return (
    <View style={styles.visualCanvas}>
      <View style={styles.visHeaderRow}>
        <Text style={styles.visCaption}>LIVE LINE · #1 TO #10</Text>
        <View style={styles.visLiveBadge}>
          <View style={styles.dotYou} />
          <Text style={styles.visLiveText}>NOW #{activeIdx + 1}</Text>
        </View>
      </View>

      <View style={styles.conveyorWindow}>
        <Animated.View style={{ transform: [{ translateY: scrollY }] }}>
          {LOOP_ITEMS.map((item, i) => {
            const logicalIdx = i % QUEUE_TOKENS.length;
            const isNow = logicalIdx === activeIdx;
            const isNext = logicalIdx === (activeIdx + 1) % QUEUE_TOKENS.length;

            return (
              <View key={`${item.num}-${i}`} style={styles.conveyorRowWrap}>
                <View
                  style={[
                    styles.conveyorRow,
                    isNow && styles.conveyorRowNow,
                    !isNow && !isNext && styles.conveyorRowDim,
                  ]}
                >
                  <View
                    style={
                      isNow
                        ? styles.dotYou
                        : isNext
                        ? styles.dotDone
                        : styles.dotWait
                    }
                  />
                  <Text style={[styles.conveyorNum, isNow && styles.laneNumYou]}>
                    {item.num}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.conveyorName, isNow && { color: colors.text, fontWeight: '800' }]}>
                      {item.name}
                    </Text>
                    <Text style={styles.conveyorSub}>{item.note}</Text>
                  </View>
                  <Text
                    style={[
                      styles.conveyorStatus,
                      isNow && { color: colors.vermilion, fontWeight: '800' },
                      isNext && { color: colors.emerald, fontWeight: '700' },
                    ]}
                  >
                    {isNow ? 'CALLING' : isNext ? 'NEXT UP' : 'WAITING'}
                  </Text>
                </View>
              </View>
            );
          })}
        </Animated.View>
      </View>
    </View>
  );
}

function TimerVisual({ tickSecs, styles, colors }) {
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

function ChatVisual({ styles }) {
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
  const { palette } = useAppTheme();
  const colors = palette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [index, setIndex] = useState(0);
  const [tickSecs, setTickSecs] = useState(292);
  const scrollRef = useRef(null);
  const { width: winWidth } = useWindowDimensions();
  const pageWidth = Math.min(winWidth, 420);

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
          <Text style={styles.brandName}>
            BasFive<Text style={styles.brandDot}>.</Text>
          </Text>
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
              <QueueVisual styles={styles} colors={colors} />
            ) : slide.key === 'timer' ? (
              <TimerVisual tickSecs={tickSecs} styles={styles} colors={colors} />
            ) : (
              <ChatVisual styles={styles} />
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

const createStyles = (colors) => StyleSheet.create({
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
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  brandName: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: -0.9,
  },
  brandDot: {
    color: colors.vermilion,
  },
  skipText: { color: colors.textSecondary, fontSize: 15, fontWeight: '600' },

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

  visHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  visLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.vermilionSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  visLiveText: {
    color: colors.vermilion,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  beaconWrap: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  beaconRing: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.vermilion,
  },
  rowProgress: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: colors.vermilion,
    borderBottomLeftRadius: 14,
  },
  laneCalled: {
    borderColor: '#ff7d47',
    backgroundColor: 'rgba(242,101,43,0.2)',
  },
  conveyorWindow: {
    height: ROW_HEIGHT * 4,
    overflow: 'hidden',
  },
  conveyorRowWrap: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
  },
  conveyorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  conveyorRowNow: {
    backgroundColor: colors.vermilionSoft,
    borderWidth: 1,
    borderColor: colors.vermilion,
  },
  conveyorRowDim: {
    opacity: 0.48,
  },
  conveyorNum: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '800',
    width: 34,
  },
  conveyorName: {
    color: colors.textSecondary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  conveyorSub: {
    color: colors.muted,
    fontSize: 11,
  },
  conveyorStatus: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  /* Slide 1: Live Queue Lane */
  lane: { gap: 10 },
  laneRow: {
    position: 'relative',
    overflow: 'hidden',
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
  dotWait: { width: 8, height: 8, borderRadius: 999, backgroundColor: colors.borderStrong },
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
  dot: { width: 7, height: 7, borderRadius: 999, backgroundColor: colors.borderStrong },
  dotActive: { width: 24, backgroundColor: colors.vermilion },
  primaryBtn: { backgroundColor: colors.vermilion, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryBtnText: { color: '#ffffff', fontSize: 15.5, fontWeight: '800' },
  secondaryBtn: { paddingVertical: 8, alignItems: 'center' },
  secondaryBtnText: { color: colors.textSecondary, fontSize: 13.5, fontWeight: '600' },
});
