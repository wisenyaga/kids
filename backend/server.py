from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, date, timedelta
import jwt
import bcrypt

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT Config
SECRET_KEY = os.environ.get('JWT_SECRET', 'childsafety_secret_key_2024')
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_HOURS = 24

# Create the main app
app = FastAPI(title="Child Safety Tracker API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

security = HTTPBearer()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ==================== MODELS ====================

class UserBase(BaseModel):
    email: EmailStr
    name: str
    role: str  # 'parent', 'teacher', 'admin'
    phone: Optional[str] = None

class UserCreate(UserBase):
    password: str
    school_id: Optional[str] = None

class User(UserBase):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    school_id: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

class UserInDB(User):
    password_hash: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict

class SchoolCreate(BaseModel):
    name: str
    address: Optional[str] = None

class School(SchoolCreate):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: datetime = Field(default_factory=datetime.utcnow)

class ClassCreate(BaseModel):
    name: str
    school_id: str
    teacher_id: Optional[str] = None

class ClassModel(ClassCreate):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: datetime = Field(default_factory=datetime.utcnow)

class ChildCreate(BaseModel):
    name: str
    parent_id: str
    class_id: str
    date_of_birth: Optional[str] = None

class Child(ChildCreate):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: datetime = Field(default_factory=datetime.utcnow)

class MovementEventCreate(BaseModel):
    child_id: str
    event_type: str  # 'left_home', 'arrived_school', 'left_school', 'arrived_home'

class MovementEvent(MovementEventCreate):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    confirmed_by: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    date: str = Field(default_factory=lambda: datetime.utcnow().strftime('%Y-%m-%d'))

class Alert(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    child_id: str
    child_name: str
    alert_type: str  # 'not_arrived_school', 'not_arrived_home'
    message: str
    read: bool = False
    recipient_id: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class MessageCreate(BaseModel):
    receiver_id: str
    content: str

class Message(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    sender_id: str
    sender_name: str
    receiver_id: str
    receiver_name: str
    content: str
    read: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

class HomeworkCreate(BaseModel):
    class_id: str
    title: str
    description: str
    due_date: str

class Homework(HomeworkCreate):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    teacher_id: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class FeeReminderCreate(BaseModel):
    child_id: str
    amount: float
    due_date: str
    description: str

class FeeReminder(FeeReminderCreate):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    paid: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)

# ==================== AUTH HELPERS ====================

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def create_token(user_id: str, role: str) -> str:
    expire = datetime.utcnow() + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)
    payload = {
        "sub": user_id,
        "role": role,
        "exp": expire
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        token = credentials.credentials
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        user = await db.users.find_one({"id": user_id})
        if user is None:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

# ==================== AUTH ROUTES ====================

@api_router.post("/auth/register")
async def register(user_data: UserCreate):
    existing = await db.users.find_one({"email": user_data.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user_dict = user_data.model_dump()
    password = user_dict.pop('password')
    user_dict['password_hash'] = hash_password(password)
    user_dict['id'] = str(uuid.uuid4())
    user_dict['created_at'] = datetime.utcnow()
    
    await db.users.insert_one(user_dict)
    
    token = create_token(user_dict['id'], user_dict['role'])
    user_response = {k: v for k, v in user_dict.items() if k not in ['password_hash', '_id']}
    if isinstance(user_response.get('created_at'), datetime):
        user_response['created_at'] = user_response['created_at'].isoformat()
    
    return {"access_token": token, "token_type": "bearer", "user": user_response}

@api_router.post("/auth/login", response_model=Token)
async def login(credentials: UserLogin):
    user = await db.users.find_one({"email": credentials.email})
    if not user or not verify_password(credentials.password, user['password_hash']):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    token = create_token(user['id'], user['role'])
    user_response = {k: v for k, v in user.items() if k not in ['password_hash', '_id']}
    if isinstance(user_response.get('created_at'), datetime):
        user_response['created_at'] = user_response['created_at'].isoformat()
    
    return Token(access_token=token, user=user_response)

@api_router.get("/auth/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    user_response = {k: v for k, v in current_user.items() if k not in ['password_hash', '_id']}
    if isinstance(user_response.get('created_at'), datetime):
        user_response['created_at'] = user_response['created_at'].isoformat()
    return user_response

# ==================== SCHOOL ROUTES ====================

@api_router.post("/schools")
async def create_school(school: SchoolCreate, current_user: dict = Depends(get_current_user)):
    if current_user['role'] != 'admin':
        raise HTTPException(status_code=403, detail="Only admins can create schools")
    school_dict = school.model_dump()
    school_dict['id'] = str(uuid.uuid4())
    school_dict['created_at'] = datetime.utcnow().isoformat()
    await db.schools.insert_one(school_dict)
    return {k: v for k, v in school_dict.items() if k != '_id'}

@api_router.get("/schools")
async def get_schools(current_user: dict = Depends(get_current_user)):
    schools = await db.schools.find().to_list(1000)
    return [{k: v for k, v in s.items() if k != '_id'} for s in schools]

# ==================== CLASS ROUTES ====================

@api_router.post("/classes")
async def create_class(class_data: ClassCreate, current_user: dict = Depends(get_current_user)):
    if current_user['role'] not in ['admin', 'teacher']:
        raise HTTPException(status_code=403, detail="Only admins and teachers can create classes")
    class_dict = class_data.model_dump()
    class_dict['id'] = str(uuid.uuid4())
    class_dict['created_at'] = datetime.utcnow().isoformat()
    await db.classes.insert_one(class_dict)
    return {k: v for k, v in class_dict.items() if k != '_id'}

@api_router.get("/classes")
async def get_classes(current_user: dict = Depends(get_current_user)):
    query = {}
    if current_user['role'] == 'teacher':
        query = {"teacher_id": current_user['id']}
    classes = await db.classes.find(query).to_list(1000)
    return [{k: v for k, v in c.items() if k != '_id'} for c in classes]

@api_router.put("/classes/{class_id}/assign-teacher")
async def assign_teacher(class_id: str, teacher_id: str, current_user: dict = Depends(get_current_user)):
    if current_user['role'] != 'admin':
        raise HTTPException(status_code=403, detail="Only admins can assign teachers")
    result = await db.classes.update_one({"id": class_id}, {"$set": {"teacher_id": teacher_id}})
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Class not found")
    return {"message": "Teacher assigned successfully"}

# ==================== CHILD ROUTES ====================

@api_router.post("/children")
async def create_child(child: ChildCreate, current_user: dict = Depends(get_current_user)):
    if current_user['role'] not in ['admin', 'teacher']:
        raise HTTPException(status_code=403, detail="Only admins and teachers can register children")
    child_dict = child.model_dump()
    child_dict['id'] = str(uuid.uuid4())
    child_dict['created_at'] = datetime.utcnow().isoformat()
    await db.children.insert_one(child_dict)
    return {k: v for k, v in child_dict.items() if k != '_id'}

@api_router.get("/children")
async def get_children(current_user: dict = Depends(get_current_user)):
    if current_user['role'] == 'parent':
        children = await db.children.find({"parent_id": current_user['id']}).to_list(1000)
    elif current_user['role'] == 'teacher':
        # Get classes taught by this teacher
        classes = await db.classes.find({"teacher_id": current_user['id']}).to_list(1000)
        class_ids = [c['id'] for c in classes]
        children = await db.children.find({"class_id": {"$in": class_ids}}).to_list(1000)
    else:
        children = await db.children.find().to_list(1000)
    return [{k: v for k, v in c.items() if k != '_id'} for c in children]

@api_router.get("/children/{child_id}")
async def get_child(child_id: str, current_user: dict = Depends(get_current_user)):
    child = await db.children.find_one({"id": child_id})
    if not child:
        raise HTTPException(status_code=404, detail="Child not found")
    return {k: v for k, v in child.items() if k != '_id'}

# ==================== MOVEMENT TRACKING ROUTES ====================

@api_router.post("/movements")
async def record_movement(event: MovementEventCreate, current_user: dict = Depends(get_current_user)):
    child = await db.children.find_one({"id": event.child_id})
    if not child:
        raise HTTPException(status_code=404, detail="Child not found")
    
    # Validate permissions
    if current_user['role'] == 'parent' and child['parent_id'] != current_user['id']:
        raise HTTPException(status_code=403, detail="Not authorized for this child")
    
    if current_user['role'] == 'teacher':
        teacher_class = await db.classes.find_one({"id": child['class_id'], "teacher_id": current_user['id']})
        if not teacher_class:
            raise HTTPException(status_code=403, detail="Not authorized for this child")
    
    # Validate event type based on role
    parent_events = ['left_home', 'arrived_home']
    teacher_events = ['arrived_school', 'left_school']
    
    if current_user['role'] == 'parent' and event.event_type not in parent_events:
        raise HTTPException(status_code=403, detail="Parents can only record home events")
    if current_user['role'] == 'teacher' and event.event_type not in teacher_events:
        raise HTTPException(status_code=403, detail="Teachers can only record school events")
    
    movement_dict = {
        "id": str(uuid.uuid4()),
        "child_id": event.child_id,
        "event_type": event.event_type,
        "confirmed_by": current_user['id'],
        "timestamp": datetime.utcnow(),
        "date": datetime.utcnow().strftime('%Y-%m-%d')
    }
    await db.movements.insert_one(movement_dict)
    
    result = {k: v for k, v in movement_dict.items() if k != '_id'}
    result['timestamp'] = result['timestamp'].isoformat()
    return result

@api_router.get("/movements/{child_id}")
async def get_movements(child_id: str, date_str: Optional[str] = None, current_user: dict = Depends(get_current_user)):
    query = {"child_id": child_id}
    if date_str:
        query["date"] = date_str
    else:
        query["date"] = datetime.utcnow().strftime('%Y-%m-%d')
    
    movements = await db.movements.find(query).sort("timestamp", 1).to_list(1000)
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in m.items() if k != '_id'} for m in movements]

@api_router.get("/movements/{child_id}/history")
async def get_movement_history(child_id: str, days: int = 7, current_user: dict = Depends(get_current_user)):
    start_date = (datetime.utcnow() - timedelta(days=days)).strftime('%Y-%m-%d')
    movements = await db.movements.find({
        "child_id": child_id,
        "date": {"$gte": start_date}
    }).sort("timestamp", -1).to_list(1000)
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in m.items() if k != '_id'} for m in movements]

@api_router.get("/movements/status/today")
async def get_today_status(current_user: dict = Depends(get_current_user)):
    today = datetime.utcnow().strftime('%Y-%m-%d')
    
    if current_user['role'] == 'parent':
        children = await db.children.find({"parent_id": current_user['id']}).to_list(1000)
    elif current_user['role'] == 'teacher':
        classes = await db.classes.find({"teacher_id": current_user['id']}).to_list(1000)
        class_ids = [c['id'] for c in classes]
        children = await db.children.find({"class_id": {"$in": class_ids}}).to_list(1000)
    else:
        children = await db.children.find().to_list(1000)
    
    statuses = []
    for child in children:
        movements = await db.movements.find({"child_id": child['id'], "date": today}).to_list(100)
        events = {m['event_type']: m for m in movements}
        
        status = {
            "child_id": child['id'],
            "child_name": child['name'],
            "left_home": 'left_home' in events,
            "arrived_school": 'arrived_school' in events,
            "left_school": 'left_school' in events,
            "arrived_home": 'arrived_home' in events,
            "last_event": max(movements, key=lambda x: x['timestamp'])['event_type'] if movements else None,
            "last_event_time": max(movements, key=lambda x: x['timestamp'])['timestamp'].isoformat() if movements else None
        }
        statuses.append(status)
    
    return statuses

# ==================== ALERTS ROUTES ====================

@api_router.post("/alerts/check")
async def check_and_create_alerts(current_user: dict = Depends(get_current_user)):
    """Check for discrepancies and create alerts"""
    today = datetime.utcnow().strftime('%Y-%m-%d')
    now = datetime.utcnow()
    alerts_created = []
    
    children = await db.children.find().to_list(1000)
    
    for child in children:
        movements = await db.movements.find({"child_id": child['id'], "date": today}).to_list(100)
        events = {m['event_type']: m for m in movements}
        
        # Check: Left home but not arrived at school (after reasonable time)
        if 'left_home' in events and 'arrived_school' not in events:
            left_time = events['left_home']['timestamp']
            if (now - left_time).total_seconds() > 3600:  # 1 hour
                existing = await db.alerts.find_one({
                    "child_id": child['id'],
                    "alert_type": "not_arrived_school",
                    "created_at": {"$gte": datetime.strptime(today, '%Y-%m-%d')}
                })
                if not existing:
                    # Get teacher for notification
                    class_info = await db.classes.find_one({"id": child['class_id']})
                    if class_info and class_info.get('teacher_id'):
                        alert = Alert(
                            child_id=child['id'],
                            child_name=child['name'],
                            alert_type="not_arrived_school",
                            message=f"{child['name']} left home but hasn't arrived at school",
                            recipient_id=class_info['teacher_id']
                        )
                        await db.alerts.insert_one(alert.model_dump())
                        alerts_created.append(alert.model_dump())
        
        # Check: Left school but not arrived home
        if 'left_school' in events and 'arrived_home' not in events:
            left_time = events['left_school']['timestamp']
            if (now - left_time).total_seconds() > 3600:  # 1 hour
                existing = await db.alerts.find_one({
                    "child_id": child['id'],
                    "alert_type": "not_arrived_home",
                    "created_at": {"$gte": datetime.strptime(today, '%Y-%m-%d')}
                })
                if not existing:
                    alert = Alert(
                        child_id=child['id'],
                        child_name=child['name'],
                        alert_type="not_arrived_home",
                        message=f"{child['name']} left school but hasn't arrived home",
                        recipient_id=child['parent_id']
                    )
                    await db.alerts.insert_one(alert.model_dump())
                    alerts_created.append(alert.model_dump())
    
    return {"alerts_created": len(alerts_created), "alerts": alerts_created}

@api_router.get("/alerts")
async def get_alerts(current_user: dict = Depends(get_current_user)):
    alerts = await db.alerts.find({"recipient_id": current_user['id']}).sort("created_at", -1).to_list(100)
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in a.items() if k != '_id'} for a in alerts]

@api_router.put("/alerts/{alert_id}/read")
async def mark_alert_read(alert_id: str, current_user: dict = Depends(get_current_user)):
    result = await db.alerts.update_one(
        {"id": alert_id, "recipient_id": current_user['id']},
        {"$set": {"read": True}}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Alert not found")
    return {"message": "Alert marked as read"}

# ==================== MESSAGING ROUTES ====================

@api_router.post("/messages")
async def send_message(msg: MessageCreate, current_user: dict = Depends(get_current_user)):
    receiver = await db.users.find_one({"id": msg.receiver_id})
    if not receiver:
        raise HTTPException(status_code=404, detail="Receiver not found")
    
    message_dict = {
        "id": str(uuid.uuid4()),
        "sender_id": current_user['id'],
        "sender_name": current_user['name'],
        "receiver_id": msg.receiver_id,
        "receiver_name": receiver['name'],
        "content": msg.content,
        "read": False,
        "created_at": datetime.utcnow()
    }
    await db.messages.insert_one(message_dict)
    result = {k: v for k, v in message_dict.items() if k != '_id'}
    result['created_at'] = result['created_at'].isoformat()
    return result

@api_router.get("/messages")
async def get_messages(current_user: dict = Depends(get_current_user)):
    messages = await db.messages.find({
        "$or": [
            {"sender_id": current_user['id']},
            {"receiver_id": current_user['id']}
        ]
    }).sort("created_at", -1).to_list(1000)
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in m.items() if k != '_id'} for m in messages]

@api_router.get("/messages/conversations")
async def get_conversations(current_user: dict = Depends(get_current_user)):
    """Get list of unique conversations"""
    messages = await db.messages.find({
        "$or": [
            {"sender_id": current_user['id']},
            {"receiver_id": current_user['id']}
        ]
    }).sort("created_at", -1).to_list(1000)
    
    conversations = {}
    for msg in messages:
        other_id = msg['receiver_id'] if msg['sender_id'] == current_user['id'] else msg['sender_id']
        other_name = msg['receiver_name'] if msg['sender_id'] == current_user['id'] else msg['sender_name']
        if other_id not in conversations:
            conversations[other_id] = {
                "user_id": other_id,
                "user_name": other_name,
                "last_message": msg['content'],
                "last_message_time": msg['created_at'].isoformat() if isinstance(msg['created_at'], datetime) else msg['created_at'],
                "unread": 0
            }
        if msg['receiver_id'] == current_user['id'] and not msg['read']:
            conversations[other_id]['unread'] += 1
    
    return list(conversations.values())

@api_router.get("/messages/{user_id}")
async def get_conversation(user_id: str, current_user: dict = Depends(get_current_user)):
    messages = await db.messages.find({
        "$or": [
            {"sender_id": current_user['id'], "receiver_id": user_id},
            {"sender_id": user_id, "receiver_id": current_user['id']}
        ]
    }).sort("created_at", 1).to_list(1000)
    
    # Mark as read
    await db.messages.update_many(
        {"sender_id": user_id, "receiver_id": current_user['id'], "read": False},
        {"$set": {"read": True}}
    )
    
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in m.items() if k != '_id'} for m in messages]

# ==================== HOMEWORK ROUTES ====================

@api_router.post("/homework")
async def create_homework(hw: HomeworkCreate, current_user: dict = Depends(get_current_user)):
    if current_user['role'] != 'teacher':
        raise HTTPException(status_code=403, detail="Only teachers can create homework")
    
    homework_dict = hw.model_dump()
    homework_dict['id'] = str(uuid.uuid4())
    homework_dict['teacher_id'] = current_user['id']
    homework_dict['created_at'] = datetime.utcnow().isoformat()
    await db.homework.insert_one(homework_dict)
    return {k: v for k, v in homework_dict.items() if k != '_id'}

@api_router.get("/homework")
async def get_homework(current_user: dict = Depends(get_current_user)):
    if current_user['role'] == 'parent':
        children = await db.children.find({"parent_id": current_user['id']}).to_list(100)
        class_ids = [c['class_id'] for c in children]
        homework = await db.homework.find({"class_id": {"$in": class_ids}}).sort("due_date", 1).to_list(100)
    elif current_user['role'] == 'teacher':
        homework = await db.homework.find({"teacher_id": current_user['id']}).sort("due_date", 1).to_list(100)
    else:
        homework = await db.homework.find().sort("due_date", 1).to_list(100)
    
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in h.items() if k != '_id'} for h in homework]

# ==================== FEE REMINDERS ROUTES ====================

@api_router.post("/fees")
async def create_fee_reminder(fee: FeeReminderCreate, current_user: dict = Depends(get_current_user)):
    if current_user['role'] not in ['admin', 'teacher']:
        raise HTTPException(status_code=403, detail="Only admins and teachers can create fee reminders")
    
    fee_dict = fee.model_dump()
    fee_dict['id'] = str(uuid.uuid4())
    fee_dict['paid'] = False
    fee_dict['created_at'] = datetime.utcnow().isoformat()
    await db.fees.insert_one(fee_dict)
    return {k: v for k, v in fee_dict.items() if k != '_id'}

@api_router.get("/fees")
async def get_fees(current_user: dict = Depends(get_current_user)):
    if current_user['role'] == 'parent':
        children = await db.children.find({"parent_id": current_user['id']}).to_list(100)
        child_ids = [c['id'] for c in children]
        fees = await db.fees.find({"child_id": {"$in": child_ids}}).sort("due_date", 1).to_list(100)
    else:
        fees = await db.fees.find().sort("due_date", 1).to_list(100)
    
    return [{k: v.isoformat() if isinstance(v, datetime) else v for k, v in f.items() if k != '_id'} for f in fees]

@api_router.put("/fees/{fee_id}/paid")
async def mark_fee_paid(fee_id: str, current_user: dict = Depends(get_current_user)):
    if current_user['role'] not in ['admin', 'teacher']:
        raise HTTPException(status_code=403, detail="Only admins and teachers can mark fees as paid")
    result = await db.fees.update_one({"id": fee_id}, {"$set": {"paid": True}})
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Fee reminder not found")
    return {"message": "Fee marked as paid"}

# ==================== USER MANAGEMENT ====================

@api_router.get("/users")
async def get_users(role: Optional[str] = None, current_user: dict = Depends(get_current_user)):
    query = {}
    if role:
        query["role"] = role
    users = await db.users.find(query).to_list(1000)
    return [{
        "id": u['id'],
        "name": u['name'],
        "email": u['email'],
        "role": u['role'],
        "phone": u.get('phone')
    } for u in users]

@api_router.get("/users/{user_id}")
async def get_user(user_id: str, current_user: dict = Depends(get_current_user)):
    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {
        "id": user['id'],
        "name": user['name'],
        "email": user['email'],
        "role": user['role'],
        "phone": user.get('phone')
    }

# ==================== HEALTH CHECK ====================

@api_router.get("/")
async def root():
    return {"message": "Child Safety Tracker API", "status": "running"}

@api_router.get("/health")
async def health():
    return {"status": "healthy"}

# Include the router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
