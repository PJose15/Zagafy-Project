import 'fake-indexeddb/auto';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {db} from '@/lib/storage/dexie-db';
import {defaultState} from '@/lib/store';
import {appendAssistantMessage,readAssistantHistory,clearAssistantHistory,importAssistantHistory} from '@/lib/storage/chat-history';
import {addChatSession,readChatSessions,updateChatSession, type CharacterChatSession} from '@/lib/types/character-chat';
import {mergeCharacterSession} from '@/lib/storage/character-history';
import {reconcileChatConflict} from '@/lib/sync/chat-conflict';
const session:CharacterChatSession={id:'session',characterId:'char',characterName:'Alice',messages:[],mode:'exploration',createdAt:'2026-10-04T01:00:00Z',updatedAt:'2026-10-04T01:00:00Z'};
beforeEach(async()=>{localStorage.clear();localStorage.setItem('zagafy_active_project','a');for(const t of [db.stories,db.chapters,db.chatMessages,db.syncQueue,db.syncMeta,db.storySnapshots,db.meta]) await t.clear();await db.stories.put({id:'a',data:JSON.stringify({...defaultState,characters:[{id:'char'}]}),updatedAt:0});await db.stories.put({id:'b',data:JSON.stringify(defaultState),updatedAt:0});});
afterEach(()=>vi.restoreAllMocks());
it('retains every assistant message with structured content beyond the old cap',async()=>{for(let i=0;i<105;i++) await appendAssistantMessage({id:`m${i}`,role:'assistant',content:'Reply',structured:{summary:'Details'}},'a');expect(await readAssistantHistory('a')).toHaveLength(105);expect((await readAssistantHistory('a'))[0].structured).toEqual({summary:'Details'});expect(await readAssistantHistory('b')).toEqual([]);});
it('rolls back failed queue writes and recovers the reply journal without a second model call',async()=>{vi.spyOn(db.syncQueue,'put').mockRejectedValueOnce(new Error('quota'));await expect(appendAssistantMessage({id:'reply',role:'assistant',content:'Rich reply'},'a')).rejects.toThrow('quota');expect(await db.chatMessages.count()).toBe(0);expect(localStorage.getItem('zagafy_chat_pending:a:reply')).not.toBeNull();await importAssistantHistory([],'a');expect((await readAssistantHistory('a'))[0].content).toBe('Rich reply');expect(localStorage.getItem('zagafy_chat_pending:a:reply')).toBeNull();});
it('clears only assistant history with recovery before durable delete queueing',async()=>{await appendAssistantMessage({id:'reply',role:'assistant',content:'Answer'},'a');await addChatSession(session,'a');await clearAssistantHistory('a');expect(await readAssistantHistory('a')).toEqual([]);expect(await readChatSessions('a')).toHaveLength(1);expect((await db.storySnapshots.toArray())[0].recoveryProtected).toBe(true);await importAssistantHistory([{id:'reply',role:'assistant',content:'Old legacy'}],'a');expect(await readAssistantHistory('a')).toEqual([]);});
it('keeps clears retryable after failed recovery storage',async()=>{await appendAssistantMessage({id:'reply',role:'assistant',content:'Answer'},'a');vi.spyOn(db.storySnapshots,'put').mockRejectedValueOnce(new Error('quota'));await expect(clearAssistantHistory('a')).rejects.toThrow('quota');expect(await readAssistantHistory('a')).toHaveLength(1);});
it('keeps a prompt before its reply when both arrive in the same millisecond', async () => {
  const timestamp = '2026-10-04T01:00:01.120Z';
  const prompt = { ...session, messages: [
    { id: 'z', role: 'user' as const, content: 'What happened?', mode: session.mode, timestamp },
  ] };
  const reply = { ...session, messages: [
    { id: 'a', role: 'character' as const, content: 'A storm.', mode: session.mode, timestamp },
  ] };
  const expected = [...prompt.messages, ...reply.messages];
  expect(mergeCharacterSession(prompt, reply).messages).toEqual(expected);
  expect(mergeCharacterSession(reply, prompt).messages).toEqual(expected);
  await addChatSession(session, 'a');
  await updateChatSession(session.id, { messages: expected }, 'a');
  expect((await readChatSessions('a'))[0].messages).toEqual(expected);
});

it('merges simultaneous character turns and separates project ownership',async()=>{await addChatSession(session,'a');await Promise.all(['One','Two'].map((content,i)=>updateChatSession(session.id,{messages:[{id:`msg${i}`,role:'character',content,mode:'exploration',timestamp:`2026-10-04T01:00:0${i}Z`}]},'a')));expect((await readChatSessions('a'))[0].messages).toHaveLength(2);expect(await readChatSessions('b')).toEqual([]);await expect(updateChatSession(session.id,{},'b')).rejects.toThrow('another project');});
it('ambiguous legacy character ownership retains raw bytes without assigning a conversation',async()=>{await db.stories.update('b',{data:JSON.stringify({...defaultState,characters:[{id:'char'}]})});localStorage.setItem('zagafy_character_chats',JSON.stringify([session]));expect(await readChatSessions('a')).toEqual([]);expect(await readChatSessions('b')).toEqual([]);expect(localStorage.getItem('zagafy_character_chats')).not.toBeNull();});
it('reconciles a concurrent character session after preserving the losing raw record',async()=>{await addChatSession(session,'a');await updateChatSession('session',{messages:[{id:'local',role:'user',content:'Local turn',timestamp:'2026-10-04T01:01:00Z',mode:'exploration'}]},'a');await reconcileChatConflict({entityType:'chatMessage',entityId:'session',localPayload:{},serverUpdatedAt:'2026-10-04T01:02:00Z',detectedAt:'2026-10-04T01:02:00Z',serverPayload:{version:2,content:'',metadata:{kind:'character-session',payload:{...session,messages:[{id:'server',role:'character',content:'Other device',timestamp:'2026-10-04T01:01:01Z',mode:'exploration'}]}}}},'a');expect((await readChatSessions('a'))[0].messages).toHaveLength(2);expect((await db.chatMessages.get('session'))?.version).toBe(2);expect(await db.storySnapshots.count()).toBe(1);});
