import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';
import ShopCard from '../components/ShopCard';
import { colors, SAFE_TOP } from '../theme';

const CATEGORIES = ['All', 'Saved', 'Salon', 'Clinic', 'Canteen', 'Repair'];
const FAV_KEY = 'basfive_favorite_shops';

export default function ShopListScreen({ user, activeTokens = [], onSelectShop }) {
  const [shops, setShops] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sortByWait, setSortByWait] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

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

  const toggleFavorite = useCallback((shopId) => {
    setFavorites((prev) => {
      const next = prev.includes(shopId)
        ? prev.filter((id) => id !== shopId)
        : [...prev, shopId];
      AsyncStorage.setItem(FAV_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  // useMemo avoids re-filtering and re-sorting on unrelated renders
  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matches = shops.filter((shop) => {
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
      // Pin favorites slightly higher when viewing All
      if (category === 'All') {
        const fa = favorites.includes(a.id) ? 0 : 1;
        const fb = favorites.includes(b.id) ? 0 : 1;
        if (fa !== fb) return fa - fb;
      }
      return sortByWait
        ? a.estimatedWaitMins - b.estimatedWaitMins
        : a.name.localeCompare(b.name);
    });
  }, [shops, favorites, searchQuery, category, sortByWait]);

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
    <View style={styles.container}>
      {/* Top Greeting + Wallet Pill */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Hi, {user.name.split(' ')[0]}</Text>
          <Text style={styles.subtitle}>
            {openCount > 0 ? `${openCount} shops open right now` : 'Where are you headed?'}
          </Text>
        </View>
        <View style={styles.walletPill}>
          <Text style={styles.walletText}>₹{Number(user.walletBalance).toFixed(0)}</Text>
        </View>
      </View>

      {/* Sticky Live Token Banner */}
      {liveToken ? (
        <TouchableOpacity
          style={styles.liveBanner}
          activeOpacity={0.88}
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

      {/* Search Bar */}
      <TextInput
        style={styles.search}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search salon, clinic, canteen, beard..."
        placeholderTextColor="#64748b"
      />

      {/* Horizontal Category Filter Chips */}
      <View style={{ marginBottom: 10 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[styles.chip, category === cat && styles.chipActive]}
              onPress={() => setCategory(cat)}
            >
              <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>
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

      {/* Sort Row */}
      <View style={styles.sortRow}>
        <Text style={styles.resultCount}>
          {filteredShops.length} {filteredShops.length === 1 ? 'shop' : 'shops'}
        </Text>
        <View style={styles.sortBtns}>
          <TouchableOpacity onPress={() => setSortByWait(true)}>
            <Text style={[styles.sortText, sortByWait && styles.sortTextActive]}>
              Shortest wait
            </Text>
          </TouchableOpacity>
          <Text style={styles.sortSep}>·</Text>
          <TouchableOpacity onPress={() => setSortByWait(false)}>
            <Text style={[styles.sortText, !sortByWait && styles.sortTextActive]}>
              A–Z
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.vermilion} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filteredShops}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 20 }}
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
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>
                {category === 'Saved' ? 'No saved shops yet' : 'No matching shops'}
              </Text>
              <Text style={styles.emptySub}>
                {category === 'Saved'
                  ? 'Tap ♡ on any shop card to pin it here for quick booking.'
                  : 'Try clearing filters or another keyword.'}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: SAFE_TOP },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  greeting: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 1 },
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
    borderRadius: 14,
    padding: 13,
    marginBottom: 14,
  },
  liveBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pulseDot: { width: 8, height: 8, borderRadius: 999, backgroundColor: colors.vermilion },
  liveBannerTitle: { color: colors.text, fontSize: 13.5, fontWeight: '800' },
  liveBannerSub: { color: colors.textSecondary, fontSize: 11.5, marginTop: 1 },
  liveBannerArrow: { color: colors.vermilion, fontSize: 12.5, fontWeight: '800' },
  search: {
    backgroundColor: colors.surface,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: colors.text,
    fontSize: 14.5,
    marginBottom: 12,
  },
  chipRow: { gap: 8, paddingRight: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.vermilion, borderColor: colors.vermilion },
  chipText: { color: colors.textSecondary, fontSize: 12.5, fontWeight: '600' },
  chipTextActive: { color: '#fff', fontWeight: '800' },
  sortRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  resultCount: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  sortBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sortText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  sortTextActive: { color: colors.text, fontWeight: '800' },
  sortSep: { color: colors.muted },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    marginTop: 24,
  },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  emptySub: { color: colors.muted, fontSize: 12.5, marginTop: 4, textAlign: 'center' },
});
