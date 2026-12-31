import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from '../api';
import ShopCard from '../components/ShopCard';

export default function ShopListScreen({ user, onSelectShop, onLogout }) {
  const [shops, setShops] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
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
    loadShops();
  }, [loadShops]);

  // useMemo avoids re-filtering and re-sorting the shop array on unrelated renders
  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matches = q
      ? shops.filter(
          (shop) =>
            shop.name.toLowerCase().includes(q) ||
            shop.category.toLowerCase().includes(q) ||
            shop.servicesAndPolicy.toLowerCase().includes(q)
        )
      : shops;

    return [...matches].sort((a, b) =>
      sortByWait ? a.estimatedWaitMins - b.estimatedWaitMins : a.name.localeCompare(b.name)
    );
  }, [shops, searchQuery, sortByWait]);

  // useCallback preserves function identity so React.memo(ShopCard) skips re-renders
  const handleSelectShop = useCallback(
    (shop) => {
      onSelectShop(shop);
    },
    [onSelectShop]
  );

  const renderItem = useCallback(
    ({ item }) => <ShopCard shop={item} onPress={handleSelectShop} />,
    [handleSelectShop]
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Hi, {user.name.split(' ')[0]}</Text>
          <Text style={styles.wallet}>Wallet Balance: Rs {Number(user.walletBalance).toFixed(2)}</Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={styles.search}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search salon, clinic, canteen, beard..."
        placeholderTextColor="#64748b"
      />

      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.chip, sortByWait && styles.chipActive]}
          onPress={() => setSortByWait(true)}
        >
          <Text style={styles.chipText}>Shortest Wait</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, !sortByWait && styles.chipActive]}
          onPress={() => setSortByWait(false)}
        >
          <Text style={styles.chipText}>A–Z</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color="#6366f1" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filteredShops}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 28 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor="#6366f1"
              onRefresh={() => {
                setRefreshing(true);
                loadShops();
              }}
            />
          }
          ListEmptyComponent={
            <Text style={styles.empty}>No matching shops found. Try another keyword.</Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 18, paddingTop: 50 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  greeting: { color: '#f8fafc', fontSize: 22, fontWeight: '800' },
  wallet: { color: '#6ee7b7', fontSize: 13, fontWeight: '600', marginTop: 2 },
  logoutBtn: {
    backgroundColor: '#1e293b',
    borderColor: '#334155',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  logoutText: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  search: {
    backgroundColor: '#1e293b',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#f8fafc',
    fontSize: 15,
    marginBottom: 10,
  },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
  },
  chipActive: { backgroundColor: '#6366f1', borderColor: '#6366f1' },
  chipText: { color: '#f8fafc', fontSize: 12, fontWeight: '600' },
  empty: { color: '#94a3b8', textAlign: 'center', marginTop: 40 },
});
