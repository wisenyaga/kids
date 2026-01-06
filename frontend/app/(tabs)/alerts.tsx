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
import { api } from '../../src/services/api';

interface Alert {
  id: string;
  child_id: string;
  child_name: string;
  alert_type: string;
  message: string;
  read: boolean;
  created_at: string;
}

export default function AlertsScreen() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAlerts = async () => {
    try {
      const response = await api.get('/alerts');
      setAlerts(response.data);
    } catch (error) {
      console.error('Error fetching alerts:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAlerts();
    setRefreshing(false);
  }, []);

  const handleMarkRead = async (alertId: string) => {
    try {
      await api.put(`/alerts/${alertId}/read`);
      setAlerts(alerts.map(a => a.id === alertId ? { ...a, read: true } : a));
    } catch (error) {
      console.error('Error marking alert as read:', error);
    }
  };

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'not_arrived_school':
        return 'school-outline';
      case 'not_arrived_home':
        return 'home-outline';
      default:
        return 'warning-outline';
    }
  };

  const getAlertColor = (type: string) => {
    switch (type) {
      case 'not_arrived_school':
        return '#ef4444';
      case 'not_arrived_home':
        return '#f59e0b';
      default:
        return '#3b82f6';
    }
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor(diff / (1000 * 60));

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return date.toLocaleDateString();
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

  const unreadAlerts = alerts.filter(a => !a.read);
  const readAlerts = alerts.filter(a => a.read);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Alerts</Text>
        {unreadAlerts.length > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadAlerts.length}</Text>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3b82f6" />
        }
      >
        {alerts.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="notifications-off-outline" size={64} color="#64748b" />
            <Text style={styles.emptyText}>No alerts yet</Text>
            <Text style={styles.emptySubtext}>
              Alerts will appear here when there are safety discrepancies
            </Text>
          </View>
        ) : (
          <>
            {unreadAlerts.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>New</Text>
                {unreadAlerts.map((alert) => (
                  <TouchableOpacity
                    key={alert.id}
                    style={[styles.alertCard, styles.alertCardUnread]}
                    onPress={() => handleMarkRead(alert.id)}
                  >
                    <View style={[styles.alertIcon, { backgroundColor: `${getAlertColor(alert.alert_type)}20` }]}>
                      <Ionicons
                        name={getAlertIcon(alert.alert_type) as any}
                        size={24}
                        color={getAlertColor(alert.alert_type)}
                      />
                    </View>
                    <View style={styles.alertContent}>
                      <Text style={styles.alertTitle}>{alert.child_name}</Text>
                      <Text style={styles.alertMessage}>{alert.message}</Text>
                      <Text style={styles.alertTime}>{formatTime(alert.created_at)}</Text>
                    </View>
                    <View style={styles.unreadDot} />
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {readAlerts.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Earlier</Text>
                {readAlerts.map((alert) => (
                  <View key={alert.id} style={styles.alertCard}>
                    <View style={[styles.alertIcon, { backgroundColor: '#334155' }]}>
                      <Ionicons
                        name={getAlertIcon(alert.alert_type) as any}
                        size={24}
                        color="#64748b"
                      />
                    </View>
                    <View style={styles.alertContent}>
                      <Text style={[styles.alertTitle, styles.alertTitleRead]}>{alert.child_name}</Text>
                      <Text style={[styles.alertMessage, styles.alertMessageRead]}>{alert.message}</Text>
                      <Text style={styles.alertTime}>{formatTime(alert.created_at)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  badge: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 12,
  },
  badgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  scrollView: {
    flex: 1,
    paddingHorizontal: 20,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
  },
  emptySubtext: {
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 40,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  alertCard: {
    flexDirection: 'row',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    alignItems: 'flex-start',
  },
  alertCardUnread: {
    borderLeftWidth: 3,
    borderLeftColor: '#ef4444',
  },
  alertIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  alertContent: {
    flex: 1,
  },
  alertTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  alertTitleRead: {
    color: '#94a3b8',
  },
  alertMessage: {
    color: '#cbd5e1',
    fontSize: 14,
    marginBottom: 8,
  },
  alertMessageRead: {
    color: '#64748b',
  },
  alertTime: {
    color: '#64748b',
    fontSize: 12,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ef4444',
    marginTop: 4,
  },
});
