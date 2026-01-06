#!/usr/bin/env python3
"""
Child Safety Tracker Backend API Test Suite
Tests all backend functionality including authentication, class management, 
movement tracking, messaging, and alerts.
"""

import requests
import json
import time
from datetime import datetime, timedelta
import uuid

# Backend URL from frontend .env
BASE_URL = "https://kidcheckapp.preview.emergentagent.com/api"

class ChildSafetyAPITester:
    def __init__(self):
        self.base_url = BASE_URL
        self.tokens = {}
        self.test_data = {}
        self.session = requests.Session()
        self.session.headers.update({'Content-Type': 'application/json'})
        
    def log(self, message, level="INFO"):
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        print(f"[{timestamp}] {level}: {message}")
        
    def make_request(self, method, endpoint, data=None, token=None, params=None):
        """Make HTTP request with proper error handling"""
        url = f"{self.base_url}{endpoint}"
        headers = {}
        
        if token:
            headers['Authorization'] = f'Bearer {token}'
            
        try:
            if method.upper() == 'GET':
                response = self.session.get(url, headers=headers, params=params)
            elif method.upper() == 'POST':
                response = self.session.post(url, headers=headers, json=data)
            elif method.upper() == 'PUT':
                response = self.session.put(url, headers=headers, json=data)
            else:
                raise ValueError(f"Unsupported method: {method}")
                
            self.log(f"{method} {endpoint} -> {response.status_code}")
            
            if response.status_code >= 400:
                self.log(f"Error response: {response.text}", "ERROR")
                
            return response
            
        except requests.exceptions.RequestException as e:
            self.log(f"Request failed: {str(e)}", "ERROR")
            return None
            
    def test_health_check(self):
        """Test basic health endpoints"""
        self.log("=== Testing Health Check ===")
        
        # Test root endpoint
        response = self.make_request('GET', '/')
        if response and response.status_code == 200:
            self.log("✅ Root endpoint working")
        else:
            self.log("❌ Root endpoint failed", "ERROR")
            return False
            
        # Test health endpoint
        response = self.make_request('GET', '/health')
        if response and response.status_code == 200:
            self.log("✅ Health endpoint working")
            return True
        else:
            self.log("❌ Health endpoint failed", "ERROR")
            return False
            
    def test_authentication(self):
        """Test user registration and login"""
        self.log("=== Testing Authentication ===")
        
        # Test parent registration
        parent_data = {
            "email": "newparent@test.com",
            "password": "test123",
            "name": "Test Parent",
            "role": "parent",
            "phone": "+1234567890"
        }
        
        response = self.make_request('POST', '/auth/register', parent_data)
        if response and response.status_code == 200:
            data = response.json()
            self.tokens['parent'] = data['access_token']
            self.test_data['parent'] = data['user']
            self.log("✅ Parent registration successful")
        else:
            self.log("❌ Parent registration failed", "ERROR")
            return False
            
        # Test teacher registration
        teacher_data = {
            "email": "newteacher@test.com", 
            "password": "test123",
            "name": "Test Teacher",
            "role": "teacher",
            "phone": "+1234567891"
        }
        
        response = self.make_request('POST', '/auth/register', teacher_data)
        if response and response.status_code == 200:
            data = response.json()
            self.tokens['teacher'] = data['access_token']
            self.test_data['teacher'] = data['user']
            self.log("✅ Teacher registration successful")
        else:
            self.log("❌ Teacher registration failed", "ERROR")
            return False
            
        # Test login with existing credentials
        login_data = {"email": "teacher@test.com", "password": "test123"}
        response = self.make_request('POST', '/auth/login', login_data)
        if response and response.status_code == 200:
            data = response.json()
            self.tokens['existing_teacher'] = data['access_token']
            self.test_data['existing_teacher'] = data['user']
            self.log("✅ Existing teacher login successful")
        else:
            self.log("❌ Existing teacher login failed", "ERROR")
            
        # Test parent login
        parent_login = {"email": "parent@test.com", "password": "test123"}
        response = self.make_request('POST', '/auth/login', parent_login)
        if response and response.status_code == 200:
            data = response.json()
            self.tokens['existing_parent'] = data['access_token']
            self.test_data['existing_parent'] = data['user']
            self.log("✅ Existing parent login successful")
        else:
            self.log("❌ Existing parent login failed", "ERROR")
            
        # Test /auth/me endpoint
        if 'teacher' in self.tokens:
            response = self.make_request('GET', '/auth/me', token=self.tokens['teacher'])
            if response and response.status_code == 200:
                self.log("✅ Auth me endpoint working")
            else:
                self.log("❌ Auth me endpoint failed", "ERROR")
                
        return True
        
    def test_class_management(self):
        """Test class creation and retrieval"""
        self.log("=== Testing Class Management ===")
        
        if 'teacher' not in self.tokens:
            self.log("❌ No teacher token available", "ERROR")
            return False
            
        # Create a class
        class_data = {
            "name": "Grade 1A",
            "school_id": str(uuid.uuid4()),
            "teacher_id": self.test_data['teacher']['id']
        }
        
        response = self.make_request('POST', '/classes', class_data, self.tokens['teacher'])
        if response and response.status_code == 200:
            data = response.json()
            self.test_data['class'] = data
            self.log("✅ Class creation successful")
        else:
            self.log("❌ Class creation failed", "ERROR")
            return False
            
        # Get classes list
        response = self.make_request('GET', '/classes', token=self.tokens['teacher'])
        if response and response.status_code == 200:
            classes = response.json()
            self.log(f"✅ Retrieved {len(classes)} classes")
        else:
            self.log("❌ Get classes failed", "ERROR")
            return False
            
        return True
        
    def test_child_management(self):
        """Test child registration and retrieval"""
        self.log("=== Testing Child Management ===")
        
        if 'teacher' not in self.tokens or 'parent' not in self.tokens:
            self.log("❌ Missing required tokens", "ERROR")
            return False
            
        if 'class' not in self.test_data:
            self.log("❌ No class data available", "ERROR")
            return False
            
        # Register a child (as teacher)
        child_data = {
            "name": "Emma Johnson",
            "parent_id": self.test_data['parent']['id'],
            "class_id": self.test_data['class']['id'],
            "date_of_birth": "2018-05-15"
        }
        
        response = self.make_request('POST', '/children', child_data, self.tokens['teacher'])
        if response and response.status_code == 200:
            data = response.json()
            self.test_data['child'] = data
            self.log("✅ Child registration successful")
        else:
            self.log("❌ Child registration failed", "ERROR")
            return False
            
        # Get children list (as teacher)
        response = self.make_request('GET', '/children', token=self.tokens['teacher'])
        if response and response.status_code == 200:
            children = response.json()
            self.log(f"✅ Teacher retrieved {len(children)} children")
        else:
            self.log("❌ Teacher get children failed", "ERROR")
            
        # Get children list (as parent)
        response = self.make_request('GET', '/children', token=self.tokens['parent'])
        if response and response.status_code == 200:
            children = response.json()
            self.log(f"✅ Parent retrieved {len(children)} children")
        else:
            self.log("❌ Parent get children failed", "ERROR")
            
        return True
        
    def test_movement_tracking(self):
        """Test movement tracking functionality"""
        self.log("=== Testing Movement Tracking ===")
        
        if 'child' not in self.test_data:
            self.log("❌ No child data available", "ERROR")
            return False
            
        child_id = self.test_data['child']['id']
        
        # Parent marks child "left_home"
        movement_data = {
            "child_id": child_id,
            "event_type": "left_home"
        }
        
        response = self.make_request('POST', '/movements', movement_data, self.tokens['parent'])
        if response and response.status_code == 200:
            self.log("✅ Parent marked child left_home")
        else:
            self.log("❌ Parent left_home failed", "ERROR")
            return False
            
        # Teacher marks child "arrived_school"
        movement_data = {
            "child_id": child_id,
            "event_type": "arrived_school"
        }
        
        response = self.make_request('POST', '/movements', movement_data, self.tokens['teacher'])
        if response and response.status_code == 200:
            self.log("✅ Teacher marked child arrived_school")
        else:
            self.log("❌ Teacher arrived_school failed", "ERROR")
            return False
            
        # Get today's status
        response = self.make_request('GET', '/movements/status/today', token=self.tokens['parent'])
        if response and response.status_code == 200:
            status = response.json()
            self.log(f"✅ Retrieved today's status for {len(status)} children")
            if status:
                child_status = status[0]
                if child_status.get('left_home') and child_status.get('arrived_school'):
                    self.log("✅ Movement tracking working correctly")
                else:
                    self.log("❌ Movement status not reflecting correctly", "ERROR")
        else:
            self.log("❌ Get today's status failed", "ERROR")
            return False
            
        # Get movement history
        response = self.make_request('GET', f'/movements/{child_id}/history', token=self.tokens['parent'])
        if response and response.status_code == 200:
            history = response.json()
            self.log(f"✅ Retrieved movement history: {len(history)} events")
        else:
            self.log("❌ Get movement history failed", "ERROR")
            
        return True
        
    def test_messaging(self):
        """Test messaging functionality"""
        self.log("=== Testing Messaging ===")
        
        if 'parent' not in self.tokens or 'teacher' not in self.tokens:
            self.log("❌ Missing required tokens", "ERROR")
            return False
            
        # Send message from parent to teacher
        message_data = {
            "receiver_id": self.test_data['teacher']['id'],
            "content": "Hello teacher, how is Emma doing in class today?"
        }
        
        response = self.make_request('POST', '/messages', message_data, self.tokens['parent'])
        if response and response.status_code == 200:
            self.log("✅ Parent sent message to teacher")
        else:
            self.log("❌ Parent send message failed", "ERROR")
            return False
            
        # Send reply from teacher to parent
        reply_data = {
            "receiver_id": self.test_data['parent']['id'],
            "content": "Emma is doing great! She participated well in today's activities."
        }
        
        response = self.make_request('POST', '/messages', reply_data, self.tokens['teacher'])
        if response and response.status_code == 200:
            self.log("✅ Teacher sent reply to parent")
        else:
            self.log("❌ Teacher send message failed", "ERROR")
            
        # Get conversations list (as parent)
        response = self.make_request('GET', '/messages/conversations', token=self.tokens['parent'])
        if response and response.status_code == 200:
            conversations = response.json()
            self.log(f"✅ Parent retrieved {len(conversations)} conversations")
        else:
            self.log("❌ Get conversations failed", "ERROR")
            
        # Get messages between users
        teacher_id = self.test_data['teacher']['id']
        response = self.make_request('GET', f'/messages/{teacher_id}', token=self.tokens['parent'])
        if response and response.status_code == 200:
            messages = response.json()
            self.log(f"✅ Retrieved {len(messages)} messages in conversation")
        else:
            self.log("❌ Get conversation messages failed", "ERROR")
            
        return True
        
    def test_alerts(self):
        """Test alerts functionality"""
        self.log("=== Testing Alerts ===")
        
        if 'teacher' not in self.tokens:
            self.log("❌ No teacher token available", "ERROR")
            return False
            
        # Check and create alerts
        response = self.make_request('POST', '/alerts/check', token=self.tokens['teacher'])
        if response and response.status_code == 200:
            data = response.json()
            self.log(f"✅ Alert check completed: {data.get('alerts_created', 0)} alerts created")
        else:
            self.log("❌ Alert check failed", "ERROR")
            return False
            
        # Get alerts list (as teacher)
        response = self.make_request('GET', '/alerts', token=self.tokens['teacher'])
        if response and response.status_code == 200:
            alerts = response.json()
            self.log(f"✅ Teacher retrieved {len(alerts)} alerts")
        else:
            self.log("❌ Get alerts failed", "ERROR")
            
        # Get alerts list (as parent)
        response = self.make_request('GET', '/alerts', token=self.tokens['parent'])
        if response and response.status_code == 200:
            alerts = response.json()
            self.log(f"✅ Parent retrieved {len(alerts)} alerts")
        else:
            self.log("❌ Parent get alerts failed", "ERROR")
            
        return True
        
    def test_user_management(self):
        """Test user management endpoints"""
        self.log("=== Testing User Management ===")
        
        if 'teacher' not in self.tokens:
            self.log("❌ No teacher token available", "ERROR")
            return False
            
        # Get all users
        response = self.make_request('GET', '/users', token=self.tokens['teacher'])
        if response and response.status_code == 200:
            users = response.json()
            self.log(f"✅ Retrieved {len(users)} users")
        else:
            self.log("❌ Get users failed", "ERROR")
            
        # Get users by role
        response = self.make_request('GET', '/users', token=self.tokens['teacher'], params={'role': 'parent'})
        if response and response.status_code == 200:
            parents = response.json()
            self.log(f"✅ Retrieved {len(parents)} parents")
        else:
            self.log("❌ Get parents failed", "ERROR")
            
        # Get specific user
        if 'parent' in self.test_data:
            parent_id = self.test_data['parent']['id']
            response = self.make_request('GET', f'/users/{parent_id}', token=self.tokens['teacher'])
            if response and response.status_code == 200:
                user = response.json()
                self.log("✅ Retrieved specific user details")
            else:
                self.log("❌ Get specific user failed", "ERROR")
                
        return True
        
    def run_all_tests(self):
        """Run all test suites"""
        self.log("Starting Child Safety Tracker Backend API Tests")
        self.log(f"Testing against: {self.base_url}")
        
        test_results = {}
        
        # Run tests in order
        test_results['health'] = self.test_health_check()
        test_results['auth'] = self.test_authentication()
        test_results['classes'] = self.test_class_management()
        test_results['children'] = self.test_child_management()
        test_results['movements'] = self.test_movement_tracking()
        test_results['messaging'] = self.test_messaging()
        test_results['alerts'] = self.test_alerts()
        test_results['users'] = self.test_user_management()
        
        # Summary
        self.log("=== TEST SUMMARY ===")
        passed = sum(1 for result in test_results.values() if result)
        total = len(test_results)
        
        for test_name, result in test_results.items():
            status = "✅ PASS" if result else "❌ FAIL"
            self.log(f"{test_name.upper()}: {status}")
            
        self.log(f"OVERALL: {passed}/{total} tests passed")
        
        if passed == total:
            self.log("🎉 ALL TESTS PASSED!")
            return True
        else:
            self.log("❌ SOME TESTS FAILED")
            return False

if __name__ == "__main__":
    tester = ChildSafetyAPITester()
    success = tester.run_all_tests()
    exit(0 if success else 1)