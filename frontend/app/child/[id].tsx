import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/services/api';

interface Child {
  id: string;
  name: string;
  parent_id: string;
  class_id: string;
  date_of_birth?: string;
}

interface MovementEvent {
  id: string;
  child_id: string;
  event_type: string;
  confirmed_by: string;
  timestamp: string;
  date: string;
}

export default function ChildDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [child, setChild] = useState<Child | null>(null);
  const [todayMovements, setTodayMovements] = useState<MovementEvent[]>([]);
  const [history, setHistory] = useState<MovementEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      const [childRes, todayRes, historyRes] = await Promise.all([
        api.get(`/children/${id}`),
        api.get(`/movements/${id}`),
        api.get(`/movements/${id}/history?days=7`),
      ]);
      setChild(childRes.data);
      setTodayMovements(todayRes.data);
      setHistory(historyRes.data);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [id]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [id]);

  const handleMarkEvent = async (eventType: string) => {
    setActionLoading(eventType);
    try {
      await api.post('/movements', { child_id: id, event_type: eventType });
      await fetchData();
      Alert.alert('Success', 'Status updated successfully');
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.detail || 'Failed to update status');
    } finally {
      setActionLoading(null);
    }
  };

  const getEventIcon = (type: string) => {
    switch (type) {
      case 'left_home': return 'exit-outline';
      case 'arrived_school': return 'school';
      case 'left_school': return 'walk';
      case 'arrived_home': return 'home';
      default: return 'time-outline';
    }
  };

  const getEventColor = (type: string) => {
    switch (type) {
      case 'left_home': return '#8b5cf6';
      case 'arrived_school': return '#3b82f6';
      case 'left_school': return '#f59e0b';
      case 'arrived_home': return '#22c55e';
      default: return '#64748b';
    }
  };

  const getEventLabel = (type: string) => {
    switch (type) {
      case 'left_home': return 'Left Home';
      case 'arrived_school': return 'Arrived at School';
      case 'left_school': return 'Left School';
      case 'arrived_home': return 'Arrived Home';
      default: return type;
    }
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (dateStr === today.toISOString().split('T')[0]) return 'Today';
    if (dateStr === yesterday.toISOString().split('T')[0]) return 'Yesterday';
    return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const getAvailableActions = () => {
    const events = todayMovements.map(m => m.event_type);
    const actions = [];

    if (user?.role === 'parent') {
      if (!events.includes('left_home')) {
        actions.push({ type: 'left_home', label: 'Mark Left Home', icon: 'exit-outline', color: '#8b5cf6' });
      }
      if (events.includes('left_school') && !events.includes('arrived_home')) {
        actions.push({ type: 'arrived_home', label: 'Mark Arrived Home', icon: 'home', color: '#22c55e' });
      }
    }

    if (user?.role === 'teacher') {
      if (events.includes('left_home') && !events.includes('arrived_school')) {
        actions.push({ type: 'arrived_school', label: 'Mark Arrived at School', icon: 'school', color: '#3b82f6' });
      }
      if (events.includes('arrived_school') && !events.includes('left_school')) {
        actions.push({ type: 'left_school', label: 'Mark Left School', icon: 'exit-outline', color: '#f59e0b' });
      }
    }

    return actions;
  };

  // Group history by date
  const groupedHistory = history.reduce((acc, event) => {
    const date = event.date;
    if (!acc[date]) acc[date] = [];
    acc[date].push(event);
    return acc;
  }, {} as Record<string, MovementEvent[]>);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      </SafeAreaView>
    );
  }

  if (!child) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={64} color="#ef4444" />
          <Text style={styles.errorText}>Child not found</Text>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const availableActions = getAvailableActions();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Child Details</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3b82f6" />
        }
      >
        <View style={styles.childHeader}>
          <View style={styles.childAvatar}>
            <Text style={styles.childAvatarText}>
              {child.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.childName}>{child.name}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Today's Journey</Text>
          <View style={styles.journeyContainer}>
            {['left_home', 'arrived_school', 'left_school', 'arrived_home'].map((eventType, index) => {
              const event = todayMovements.find(m => m.event_type === eventType);
              const isCompleted = !!event;
              const isNext = !isCompleted && index === todayMovements.length;

              return (
                <View key={eventType} style={styles.journeyStep}>
                  <View style={[
                    styles.journeyIcon,
                    isCompleted && { backgroundColor: getEventColor(eventType) },
                    isNext && styles.journeyIconNext,
                  ]}>
                    <Ionicons
                      name={getEventIcon(eventType) as any}
                      size={20}
                      color={isCompleted ? '#fff' : '#64748b'}
                    />
                  </View>
                  <Text style={[styles.journeyLabel, isCompleted && styles.journeyLabelCompleted]}>
                    {getEventLabel(eventType)}
                  </Text>
                  {event && (
                    <Text style={styles.journeyTime}>{formatTime(event.timestamp)}</Text>
                  )}
                  {index < 3 && (
                    <View style={[
                      styles.journeyLine,
                      isCompleted && styles.journeyLineCompleted,
                    ]} />
                  )}
                </View>
              );
            })}
          </View>
        </View>

        {availableActions.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <View style={styles.actionsContainer}>
              {availableActions.map((action) => (
                <TouchableOpacity
                  key={action.type}
                  style={[styles.actionButton, { backgroundColor: action.color }]}
                  onPress={() => handleMarkEvent(action.type)}
                  disabled={actionLoading === action.type}
                >
                  {actionLoading === action.type ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name={action.icon as any} size={24} color="#fff" />
                      <Text style={styles.actionText}>{action.label}</Text>
                    </>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Movement History (7 days)</Text>
          {Object.keys(groupedHistory).length === 0 ? (
            <View style={styles.emptyHistory}>
              <Text style={styles.emptyHistoryText}>No movement history</Text>
            </View>
          ) : (
            Object.entries(groupedHistory).map(([date, events]) => (
              <View key={date} style={styles.historyDay}>
                <Text style={styles.historyDate}>{formatDate(date)}</Text>
                {events.map((event) => (
                  <View key={event.id} style={styles.historyEvent}>
                    <View style={[styles.historyIcon, { backgroundColor: getEventColor(event.event_type) }]}>
                      <Ionicons name={getEventIcon(event.event_type) as any} size={16} color="#fff" />
                    </View>
                    <Text style={styles.historyLabel}>{getEventLabel(event.event_type)}</Text>
                    <Text style={styles.historyTime}>{formatTime(event.timestamp)}</Text>
                  </View>
                ))}
              </View>
            ))
          )}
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
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    color: '#fff',
    fontSize: 18,
    marginTop: 16,
  },
  backBtn: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 24,
  },
  backBtnText: {
    color: '#fff',
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1e293b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  scrollView: {
    flex: 1,
  },
  childHeader: {
    alignItems: 'center',
    padding: 24,
  },
  childAvatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  childAvatarText: {
    color: '#fff',
    fontSize: 32,
    fontWeight: 'bold',
  },
  childName: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  section: {
    padding: 20,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
  },
  journeyContainer: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 20,
  },
  journeyStep: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    position: 'relative',
  },
  journeyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  journeyIconNext: {
    borderWidth: 2,
    borderColor: '#3b82f6',
    borderStyle: 'dashed',
  },
  journeyLabel: {
    color: '#64748b',
    fontSize: 14,
    flex: 1,
  },
  journeyLabelCompleted: {
    color: '#fff',
  },
  journeyTime: {
    color: '#22c55e',
    fontSize: 14,
    fontWeight: '600',
  },
  journeyLine: {
    position: 'absolute',
    left: 19,
    top: 52,
    width: 2,
    height: 24,
    backgroundColor: '#334155',
  },
  journeyLineCompleted: {
    backgroundColor: '#22c55e',
  },
  actionsContainer: {
    gap: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 12,
  },
  actionText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  emptyHistory: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
  },
  emptyHistoryText: {
    color: '#64748b',
  },
  historyDay: {
    marginBottom: 16,
  },
  historyDate: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  historyEvent: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  historyIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  historyLabel: {
    color: '#fff',
    flex: 1,
  },
  historyTime: {
    color: '#64748b',
    fontSize: 12,
  },
});
