import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/services/api';

interface ChildStatus {
  child_id: string;
  child_name: string;
  left_home: boolean;
  arrived_school: boolean;
  left_school: boolean;
  arrived_home: boolean;
  last_event: string | null;
  last_event_time: string | null;
}

interface Alert {
  id: string;
  child_name: string;
  alert_type: string;
  message: string;
  read: boolean;
  created_at: string;
}

export default function HomeScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [statuses, setStatuses] = useState<ChildStatus[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      const [statusRes, alertsRes] = await Promise.all([
        api.get('/movements/status/today'),
        api.get('/alerts'),
      ]);
      setStatuses(statusRes.data);
      setAlerts(alertsRes.data.filter((a: Alert) => !a.read).slice(0, 3));
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, []);

  const getStatusColor = (status: ChildStatus) => {
    if (status.arrived_home) return '#22c55e';
    if (status.left_school) return '#f59e0b';
    if (status.arrived_school) return '#3b82f6';
    if (status.left_home) return '#8b5cf6';
    return '#64748b';
  };

  const getStatusText = (status: ChildStatus) => {
    if (status.arrived_home) return 'Arrived Home';
    if (status.left_school) return 'Left School';
    if (status.arrived_school) return 'At School';
    if (status.left_home) return 'On Way to School';
    return 'No activity today';
  };

  const getStatusIcon = (status: ChildStatus) => {
    if (status.arrived_home) return 'home';
    if (status.left_school) return 'walk';
    if (status.arrived_school) return 'school';
    if (status.left_home) return 'bus';
    return 'time-outline';
  };

  const formatTime = (timeStr: string | null) => {
    if (!timeStr) return '';
    const date = new Date(timeStr);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3b82f6" />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hello, {user?.name?.split(' ')[0]}</Text>
            <Text style={styles.subGreeting}>
              {user?.role === 'parent' ? 'Track your children safely' : 'Manage your students'}
            </Text>
          </View>
          <View style={styles.roleTag}>
            <Text style={styles.roleText}>{user?.role}</Text>
          </View>
        </View>

        {alerts.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Active Alerts</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/alerts')}>
                <Text style={styles.seeAll}>See all</Text>
              </TouchableOpacity>
            </View>
            {alerts.map((alert) => (
              <View key={alert.id} style={styles.alertCard}>
                <View style={styles.alertIcon}>
                  <Ionicons name="warning" size={20} color="#ef4444" />
                </View>
                <View style={styles.alertContent}>
                  <Text style={styles.alertTitle}>{alert.child_name}</Text>
                  <Text style={styles.alertMessage}>{alert.message}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Today's Status</Text>
            <TouchableOpacity onPress={onRefresh}>
              <Ionicons name="refresh" size={20} color="#3b82f6" />
            </TouchableOpacity>
          </View>
          {statuses.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="people-outline" size={48} color="#64748b" />
              <Text style={styles.emptyText}>
                {user?.role === 'parent'
                  ? 'No children registered yet'
                  : 'No students in your class'}
              </Text>
              {user?.role === 'teacher' && (
                <TouchableOpacity
                  style={styles.addButton}
                  onPress={() => router.push('/(tabs)/children')}
                >
                  <Text style={styles.addButtonText}>Add Students</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            statuses.map((status) => (
              <TouchableOpacity
                key={status.child_id}
                style={styles.statusCard}
                onPress={() => router.push(`/child/${status.child_id}`)}
              >
                <View style={[styles.statusIndicator, { backgroundColor: getStatusColor(status) }]}>
                  <Ionicons name={getStatusIcon(status) as any} size={24} color="#fff" />
                </View>
                <View style={styles.statusContent}>
                  <Text style={styles.childName}>{status.child_name}</Text>
                  <Text style={styles.statusText}>{getStatusText(status)}</Text>
                  {status.last_event_time && (
                    <Text style={styles.timeText}>Last update: {formatTime(status.last_event_time)}</Text>
                  )}
                </View>
                <View style={styles.statusSteps}>
                  <View style={[styles.step, status.left_home && styles.stepActive]} />
                  <View style={[styles.step, status.arrived_school && styles.stepActive]} />
                  <View style={[styles.step, status.left_school && styles.stepActive]} />
                  <View style={[styles.step, status.arrived_home && styles.stepActive]} />
                </View>
                <Ionicons name="chevron-forward" size={20} color="#64748b" />
              </TouchableOpacity>
            ))
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.actionsGrid}>
            {user?.role === 'parent' && (
              <>
                <TouchableOpacity
                  style={[styles.actionCard, { backgroundColor: '#8b5cf6' }]}
                  onPress={() => router.push('/(tabs)/children')}
                >
                  <Ionicons name="exit-outline" size={28} color="#fff" />
                  <Text style={styles.actionText}>Mark Departure</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionCard, { backgroundColor: '#22c55e' }]}
                  onPress={() => router.push('/(tabs)/children')}
                >
                  <Ionicons name="home-outline" size={28} color="#fff" />
                  <Text style={styles.actionText}>Mark Arrival</Text>
                </TouchableOpacity>
              </>
            )}
            {user?.role === 'teacher' && (
              <>
                <TouchableOpacity
                  style={[styles.actionCard, { backgroundColor: '#3b82f6' }]}
                  onPress={() => router.push('/(tabs)/children')}
                >
                  <Ionicons name="checkbox-outline" size={28} color="#fff" />
                  <Text style={styles.actionText}>Confirm Arrivals</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionCard, { backgroundColor: '#f59e0b' }]}
                  onPress={() => router.push('/(tabs)/children')}
                >
                  <Ionicons name="exit-outline" size={28} color="#fff" />
                  <Text style={styles.actionText}>Mark Departures</Text>
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: '#06b6d4' }]}
              onPress={() => router.push('/(tabs)/messages')}
            >
              <Ionicons name="chatbubble-outline" size={28} color="#fff" />
              <Text style={styles.actionText}>Send Message</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionCard, { backgroundColor: '#ec4899' }]}
              onPress={() => router.push('/(tabs)/alerts')}
            >
              <Ionicons name="notifications-outline" size={28} color="#fff" />
              <Text style={styles.actionText}>View Alerts</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: 10,
  },
  greeting: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  subGreeting: {
    fontSize: 14,
    color: '#94a3b8',
    marginTop: 4,
  },
  roleTag: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  roleText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  section: {
    padding: 20,
    paddingTop: 0,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
  },
  seeAll: {
    color: '#3b82f6',
    fontSize: 14,
  },
  alertCard: {
    flexDirection: 'row',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#ef4444',
  },
  alertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  alertContent: {
    flex: 1,
  },
  alertTitle: {
    color: '#fff',
    fontWeight: '600',
    marginBottom: 4,
  },
  alertMessage: {
    color: '#94a3b8',
    fontSize: 13,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  statusIndicator: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  statusContent: {
    flex: 1,
  },
  childName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  statusText: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 2,
  },
  timeText: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 4,
  },
  statusSteps: {
    flexDirection: 'row',
    gap: 4,
    marginRight: 12,
  },
  step: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#334155',
  },
  stepActive: {
    backgroundColor: '#22c55e',
  },
  emptyCard: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 32,
    alignItems: 'center',
  },
  emptyText: {
    color: '#94a3b8',
    marginTop: 16,
    textAlign: 'center',
  },
  addButton: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 16,
  },
  addButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
  },
  actionCard: {
    width: '47%',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  actionText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});
