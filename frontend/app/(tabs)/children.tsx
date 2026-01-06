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
  Modal,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/services/api';

interface Child {
  id: string;
  name: string;
  parent_id: string;
  class_id: string;
  date_of_birth?: string;
}

interface ChildStatus {
  child_id: string;
  child_name: string;
  left_home: boolean;
  arrived_school: boolean;
  left_school: boolean;
  arrived_home: boolean;
}

export default function ChildrenScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [children, setChildren] = useState<Child[]>([]);
  const [statuses, setStatuses] = useState<Record<string, ChildStatus>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [newChildName, setNewChildName] = useState('');
  const [newChildParentId, setNewChildParentId] = useState('');
  const [parents, setParents] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      const [childrenRes, statusRes] = await Promise.all([
        api.get('/children'),
        api.get('/movements/status/today'),
      ]);
      setChildren(childrenRes.data);
      
      const statusMap: Record<string, ChildStatus> = {};
      statusRes.data.forEach((s: ChildStatus) => {
        statusMap[s.child_id] = s;
      });
      setStatuses(statusMap);

      if (user?.role === 'teacher' || user?.role === 'admin') {
        const [parentsRes, classesRes] = await Promise.all([
          api.get('/users?role=parent'),
          api.get('/classes'),
        ]);
        setParents(parentsRes.data);
        setClasses(classesRes.data);
        if (classesRes.data.length > 0) {
          setSelectedClassId(classesRes.data[0].id);
        }
      }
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

  const handleMarkEvent = async (childId: string, eventType: string) => {
    setActionLoading(`${childId}-${eventType}`);
    try {
      await api.post('/movements', { child_id: childId, event_type: eventType });
      await fetchData();
      Alert.alert('Success', 'Status updated successfully');
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.detail || 'Failed to update status');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddChild = async () => {
    if (!newChildName || !newChildParentId || !selectedClassId) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    try {
      await api.post('/children', {
        name: newChildName,
        parent_id: newChildParentId,
        class_id: selectedClassId,
      });
      setModalVisible(false);
      setNewChildName('');
      setNewChildParentId('');
      await fetchData();
      Alert.alert('Success', 'Child registered successfully');
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.detail || 'Failed to register child');
    }
  };

  const getNextAction = (status: ChildStatus | undefined) => {
    if (!status) return null;
    if (user?.role === 'parent') {
      if (!status.left_home) return { type: 'left_home', label: 'Left Home', icon: 'exit-outline', color: '#8b5cf6' };
      if (status.left_school && !status.arrived_home) return { type: 'arrived_home', label: 'Arrived Home', icon: 'home', color: '#22c55e' };
      return null;
    }
    if (user?.role === 'teacher') {
      if (status.left_home && !status.arrived_school) return { type: 'arrived_school', label: 'Arrived at School', icon: 'school', color: '#3b82f6' };
      if (status.arrived_school && !status.left_school) return { type: 'left_school', label: 'Left School', icon: 'exit-outline', color: '#f59e0b' };
      return null;
    }
    return null;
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
      <View style={styles.header}>
        <Text style={styles.title}>
          {user?.role === 'parent' ? 'My Children' : 'Students'}
        </Text>
        {(user?.role === 'teacher' || user?.role === 'admin') && (
          <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
            <Ionicons name="add" size={24} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3b82f6" />
        }
      >
        {children.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="people-outline" size={64} color="#64748b" />
            <Text style={styles.emptyText}>
              {user?.role === 'parent'
                ? 'No children registered yet. Contact your school to add your children.'
                : 'No students in your class. Add students to get started.'}
            </Text>
          </View>
        ) : (
          children.map((child) => {
            const status = statuses[child.id];
            const nextAction = getNextAction(status);

            return (
              <TouchableOpacity
                key={child.id}
                style={styles.childCard}
                onPress={() => router.push(`/child/${child.id}`)}
              >
                <View style={styles.childInfo}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {child.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.childDetails}>
                    <Text style={styles.childName}>{child.name}</Text>
                    <View style={styles.statusBadges}>
                      <View style={[styles.badge, status?.left_home ? styles.badgeActive : styles.badgeInactive]}>
                        <Ionicons name="exit-outline" size={12} color={status?.left_home ? '#fff' : '#64748b'} />
                      </View>
                      <View style={[styles.badge, status?.arrived_school ? styles.badgeActive : styles.badgeInactive]}>
                        <Ionicons name="school" size={12} color={status?.arrived_school ? '#fff' : '#64748b'} />
                      </View>
                      <View style={[styles.badge, status?.left_school ? styles.badgeActive : styles.badgeInactive]}>
                        <Ionicons name="walk" size={12} color={status?.left_school ? '#fff' : '#64748b'} />
                      </View>
                      <View style={[styles.badge, status?.arrived_home ? styles.badgeActive : styles.badgeInactive]}>
                        <Ionicons name="home" size={12} color={status?.arrived_home ? '#fff' : '#64748b'} />
                      </View>
                    </View>
                  </View>
                </View>

                {nextAction && (
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: nextAction.color }]}
                    onPress={() => handleMarkEvent(child.id, nextAction.type)}
                    disabled={actionLoading === `${child.id}-${nextAction.type}`}
                  >
                    {actionLoading === `${child.id}-${nextAction.type}` ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <>
                        <Ionicons name={nextAction.icon as any} size={18} color="#fff" />
                        <Text style={styles.actionText}>{nextAction.label}</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add New Student</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.modalInput}
              placeholder="Child's Name"
              placeholderTextColor="#64748b"
              value={newChildName}
              onChangeText={setNewChildName}
            />

            <Text style={styles.modalLabel}>Select Parent</Text>
            <ScrollView style={styles.selectList} horizontal showsHorizontalScrollIndicator={false}>
              {parents.map((parent) => (
                <TouchableOpacity
                  key={parent.id}
                  style={[
                    styles.selectItem,
                    newChildParentId === parent.id && styles.selectItemActive,
                  ]}
                  onPress={() => setNewChildParentId(parent.id)}
                >
                  <Text style={[
                    styles.selectItemText,
                    newChildParentId === parent.id && styles.selectItemTextActive,
                  ]}>
                    {parent.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.modalLabel}>Select Class</Text>
            <ScrollView style={styles.selectList} horizontal showsHorizontalScrollIndicator={false}>
              {classes.map((cls) => (
                <TouchableOpacity
                  key={cls.id}
                  style={[
                    styles.selectItem,
                    selectedClassId === cls.id && styles.selectItemActive,
                  ]}
                  onPress={() => setSelectedClassId(cls.id)}
                >
                  <Text style={[
                    styles.selectItemText,
                    selectedClassId === cls.id && styles.selectItemTextActive,
                  ]}>
                    {cls.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity style={styles.modalButton} onPress={handleAddChild}>
              <Text style={styles.modalButtonText}>Add Student</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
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
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 40,
  },
  childCard: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  childInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  childDetails: {
    flex: 1,
  },
  childName: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  statusBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeActive: {
    backgroundColor: '#22c55e',
  },
  badgeInactive: {
    backgroundColor: '#334155',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 8,
  },
  actionText: {
    color: '#fff',
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1e293b',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  modalInput: {
    backgroundColor: '#0f172a',
    borderRadius: 12,
    padding: 16,
    color: '#fff',
    fontSize: 16,
    marginBottom: 16,
  },
  modalLabel: {
    color: '#94a3b8',
    marginBottom: 12,
  },
  selectList: {
    marginBottom: 16,
  },
  selectItem: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 8,
  },
  selectItemActive: {
    backgroundColor: '#3b82f6',
  },
  selectItemText: {
    color: '#94a3b8',
  },
  selectItemTextActive: {
    color: '#fff',
  },
  modalButton: {
    backgroundColor: '#3b82f6',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  modalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
