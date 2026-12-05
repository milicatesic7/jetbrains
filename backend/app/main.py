from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import socketio
from .config import ADMIN_TOKEN, CORS_ORIGINS, APP_URL
from .database import store

sio=socketio.AsyncServer(async_mode='asgi', cors_allowed_origins=CORS_ORIGINS)
api=FastAPI(title='JetBrains Quest API')
api.add_middleware(CORSMiddleware,allow_origins=CORS_ORIGINS,allow_credentials=True,allow_methods=['*'],allow_headers=['*'])
class JoinBody(BaseModel): nickname:str=Field(min_length=1,max_length=24); avatar:str='blue'; player_id:str|None=None
async def publish(event='lobby:updated'):
    data=store.snapshot(); await sio.emit(event,data); await sio.emit('session:state',data); return data
async def admin(token):
    if token!=ADMIN_TOKEN: raise HTTPException(401,'Invalid admin token')
@api.get('/api/config')
def config(): return {'app_url':APP_URL,'max_players':store.snapshot()['max_players']}
@api.get('/api/session')
def session(): return store.snapshot()
@api.post('/api/players')
async def join(body:JoinBody):
    try: pid=store.join(body.nickname,body.avatar,body.player_id)
    except ValueError as e: raise HTTPException(409,str(e))
    await sio.emit('player:joined',{'player_id':pid}); await publish(); return {'player_id':pid,'session':store.snapshot()}
@api.post('/api/admin/start')
async def start(x_admin_token:str|None=Header(default=None)):
    await admin(x_admin_token)
    try: store.start()
    except ValueError as e: raise HTTPException(409,str(e))
    return await publish('game:started')
@api.post('/api/admin/end')
async def end(x_admin_token:str|None=Header(default=None)):
    await admin(x_admin_token)
    try: store.end()
    except ValueError as e: raise HTTPException(409,str(e))
    return await publish('game:finished')
@api.post('/api/admin/reset')
async def reset(x_admin_token:str|None=Header(default=None)):
    await admin(x_admin_token); store.reset(); return await publish('session:reset')
@sio.event
async def connect(sid,environ,auth=None): await sio.emit('session:state',store.snapshot(),to=sid)
@sio.event
async def disconnect(sid): pass
@sio.on('player:reconnect')
async def reconnect(sid,data):
    pid=(data or {}).get('player_id')
    if pid: store.set_connected(pid,True)
    await sio.emit('session:state',store.snapshot(),to=sid); await publish()
@sio.on('player:join')
async def socket_join(sid,data):
    try: pid=store.join(data.get('nickname',''),data.get('avatar','blue'),data.get('player_id'))
    except ValueError as e: await sio.emit('join:error',{'message':str(e)},to=sid); return
    await sio.emit('player:joined',{'player_id':pid},to=sid); await publish()
@sio.on('organizer:start')
async def socket_start(sid,data):
    if (data or {}).get('token')!=ADMIN_TOKEN: return
    try: store.start(); await publish('game:started')
    except ValueError: pass
@sio.on('organizer:end')
async def socket_end(sid,data):
    if (data or {}).get('token')==ADMIN_TOKEN:
        try: store.end(); await publish('game:finished')
        except ValueError: pass
@sio.on('organizer:reset')
async def socket_reset(sid,data):
    if (data or {}).get('token')==ADMIN_TOKEN: store.reset(); await publish('session:reset')
app=socketio.ASGIApp(sio,other_asgi_app=api)
