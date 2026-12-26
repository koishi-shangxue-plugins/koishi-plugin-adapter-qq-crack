const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Context, h, SessionError } = require('koishi')
const { buildSync } = require('esbuild')
const { resolve } = require('node:path')

// Test this checkout without replacing a running Koishi instance's lib/.
const sources = ['index', 'internal', 'media/audio', 'message/card', 'message/reply', 'message/suggestions', 'transport/dispatch']
const build = buildSync({
  stdin: {
    contents: sources.map(path => "export * from './" + path + "'").join('\n'),
    resolveDir: resolve(__dirname, '../src'),
  },
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false,
})
const lib = {}
new Function('module', 'require', build.outputFiles[0].text)(lib, require)
const { QQBot, Config, adaptSession, dispatchQQEvent, replyFields, canReply, validateTarget,
  groupAudioFormat, parseQQCardElement, checkSuggestions, GroupInternal } = lib.exports

function setup(t) {
  const ctx = new Context()
  ctx.plugin(require('@cordisjs/plugin-http').default)
  const bot = new QQBot(ctx, Config({
    id: 'test', secret: 'unused', type: 'public', disableUserNamePersist: true,
    autoStreamText: [], useMarkdownIfAt: true,
  }))
  bot.user = { id: 'bot' }
  bot.selfOpenid = 'me'
  bot.getAccessToken = async () => { throw new Error('unexpected network request') }
  t.after(() => bot.stop())
  return bot
}

function message(author = {}, options = {}) {
  return {
    op: 0, t: 'GROUP_MESSAGE_CREATE', id: 'outer',
    d: { id: 'mid', group_openid: 'g', content: 'hello', timestamp: new Date().toISOString(),
      author: { member_openid: 'u', username: 'Alice', ...author }, ...options },
  }
}

test('group nickname, account name, avatar and mentions stay distinct', async t => {
  const bot = setup(t)
  const packet = message({ bot: false, avatar: 'img', member_nickname: 'Nick' }, {
    content: '<@other> <@me> <@fake>',
    mentions: [
      { scope: 'single', member_openid: 'other', member_nickname: 'Other' },
      { scope: 'single', member_openid: 'me', is_you: true },
    ],
    union_group_openid: 'union',
  })
  packet.t = 'GROUP_AT_MESSAGE_CREATE'
  const s = await adaptSession(bot, packet)
  assert.equal(s.userId, 'u')
  assert.equal(s.guildId, 'g')
  assert.equal(s.qq.d.union_group_openid, 'union')
  assert.equal(s.event.member.nick, 'Nick')
  assert.equal(s.event.user.name, 'Alice')
  assert.equal(s.event.user.avatar, 'img')
  assert.equal(s.event.user.isBot, false)
  const ats = s.elements.filter(e => e.type === 'at')
  assert.deepEqual(ats.map(e => e.attrs.id), ['other', bot.selfId])
  assert.equal(ats[0].attrs.name, 'Other')
  const second = await adaptSession(bot, message({ member_role: 'admin' }, { group_openid: 'g2', content: '<@fake>' }))
  assert.equal(second.event.member.nick, undefined)
  assert.equal(second.event.member.roles[0].id, 'admin')
  assert.equal(second.elements[0].type, 'text')
})

test('partial private profiles and concurrent refresh do not replace newer push data', async t => {
  const bot = setup(t)
  let count = 0, finish
  bot.internal.getUserInfo = () => new Promise(resolve => { count++; finish = resolve })
  const pending = Promise.all([bot.getUser('u'), bot.getUser('u')])
  await new Promise(resolve => setImmediate(resolve))
  const packet = message({ user_openid: 'u', avatar: 'new' }, { group_openid: undefined })
  packet.t = 'C2C_MESSAGE_CREATE'
  const s = await adaptSession(bot, packet)
  assert.equal(s.channelId, 'private:u')
  finish({ username: 'old', avatar: 'old' })
  const [a, b] = await pending
  assert.equal(count, 1)
  assert.equal(a.name, 'Alice')
  assert.equal(b.avatar, 'new')
  packet.d.author = { user_openid: 'u', avatar: 'newer', username: '  ' }
  assert.equal((await adaptSession(bot, packet)).event.user.name, 'Alice')
  assert.equal((await bot.getUser('u')).avatar, 'newer')
})

test('avatar-only push survives a failed lookup, then merges a name-only push', async t => {
  const bot = setup(t)
  bot.internal.getGroupMember = async () => { throw new Error('denied') }
  bot.internal.getUserInfo = async () => { throw new Error('not a friend') }
  const a = await adaptSession(bot, message({ username: 'u', avatar: 'official' }))
  assert.equal(a.event.user.avatar, 'official')
  assert.equal(a.event.user.name, undefined)
  const b = await adaptSession(bot, message())
  assert.equal(b.event.user.avatar, 'official')
  assert.equal(b.event.user.name, 'Alice')
})

test('member pagination maps Satori fields, permission failures propagate', async t => {
  const bot = setup(t)
  const member = { member_openid: 'u', username: 'Alice', member_role: 'admin', joined_at: '2026-01-01T00:00:00Z' }
  bot.internal.getGroupMembers = async (g, { cursor }) => {
    assert.equal(cursor, 'start')
    return { members: [member], next_cursor: 'next' }
  }
  const page = await bot.getGuildMemberList('g', 'start')
  assert.equal(page.next, 'next')
  assert.equal(page.data[0].joinedAt, Date.parse(member.joined_at))
  assert.equal(page.data[0].user.id, 'u')
  bot.internal.getGroupMember = async () => { throw new Error('40012010') }
  await assert.rejects(bot.getGuildMember('g', 'u'), /40012010/)
})

test('message windows, event whitelist, destination and shared reply sequence', async t => {
  const s = await adaptSession(setup(t), message())
  const age = minutes => Date.now() - minutes * 60_000
  s.timestamp = age(59)
  assert.deepEqual(replyFields(s, 'g'), { msg_id: 'mid', msg_seq: 1 })
  validateTarget(s, 'private:u')
  assert.equal(replyFields(s, 'private:u').msg_seq, 2)
  assert.throws(() => validateTarget(s, 'private:other'))
  assert.throws(() => replyFields(s, 'g', 'msg', 'evt'))
  s.timestamp = age(61)
  assert.equal(canReply(s), false)
  assert.throws(() => validateTarget(s, 'private:u'))
  assert.equal(canReply({ platform: 'qqguild', messageId: 'a', timestamp: age(6) }), false)
  const event = { qq: { t: 'GROUP_BOT_RECV_SCOPE_CHANGE', id: 'outer' }, timestamp: age(1) }
  assert.deepEqual(replyFields(event, 'g'), { event_id: 'outer' })
  assert.deepEqual(replyFields(event, 'private:u'), {})
  event.timestamp = age(6)
  assert.deepEqual(replyFields(event, 'g'), {})
})

test('group to private keeps user target and prevents implicit everyone pings', async t => {
  const bot = setup(t)
  const session = await adaptSession(bot, message())
  const calls = []
  bot.internal.sendMessage = bot.internal.sendPrivateMessage = async (target, payload) => {
    calls.push({ target, ...payload })
    return { id: 'sent', timestamp: new Date().toISOString() }
  }
  await bot.sendMessage('g', h('at', { type: 'all' }), undefined, { session })
  await bot.sendPrivateMessage('u', 'ok', undefined, { session })
  await bot.sendMessage('g', h.text('<qqbot-at-everyone />'))
  assert.equal(calls[0].content, '<qqbot-at-everyone />')
  assert.equal(calls[1].target, 'u')
  assert.equal(calls[1].msg_id, 'mid')
  assert.equal(calls[1].msg_seq, 2)
  assert.ok(!calls[2].content.includes('<qqbot-at-everyone'))
})

test('member removal reports QQ restrictions and preserves unknown errors', async t => {
  const bot = setup(t)
  t.mock.method(bot.logger, 'warn', () => {})
  for (const [data, reason] of [
    [{ err_code: 40104002 }, /机器人或操作者自身不可被移除.*40104002/],
    [{ code: '40103011' }, /开放平台.*40103011/],
    [{ code: 40103012 }, /群主.*40103012/],
  ]) {
    bot.internal.batchRemoveGroupMembers = async () => { throw { response: { data } } }
    await assert.rejects(bot.kickGuildMember('g', 'u'), error => {
      assert.ok(error instanceof SessionError)
      assert.match(error.message, reason)
      return true
    })
  }
  const unexpected = new Error('unexpected')
  bot.internal.batchRemoveGroupMembers = async () => { throw unexpected }
  await assert.rejects(bot.kickGuildMembers('g', ['u']), error => error === unexpected)
})

test('a failed group recall cannot delete a private message', async t => {
  const bot = setup(t)
  let privateCalls = 0
  bot.internal.deletePrivateMessage = async () => { privateCalls++ }
  for (const code of [40064009, 40064010, 50000001]) {
    bot.internal.deleteMessage = async () => { throw { response: { data: { err_code: code } } } }
    if (code === 40064010) await bot.deleteMessage('g', 'mid')
    else await assert.rejects(bot.deleteMessage('g', 'mid'))
  }
  assert.equal(privateCalls, 0)
})

test('state invalidation precedes raw listeners, remains isolated by group', async t => {
  const bot = setup(t)
  let count = 0, read
  bot.internal.getBotGroupState = async () => ({ revision: ++count })
  const get = id => bot.internal.getCachedBotGroupState(id)
  const a = await get('a'), b = await get('b')
  const seen = []
  bot.dispatch = s => { seen.push(s); if (s.type === 'internal') read = get('a') }
  const d = { group_openid: 'a', member_openid: 'me', member_role: 'admin', timestamp: 1234, op_member_openid: 'owner' }
  await dispatchQQEvent(bot, { t: 'GROUP_MEMBER_ROLE_CHANGE', d })
  assert.notEqual(await read, a)
  assert.equal(await get('b'), b)
  assert.equal(seen[0].event._data, d)
  assert.equal(seen[1].timestamp, 1234000)
  assert.equal(seen[1].operatorId, 'owner')
  assert.equal(seen[1].event.member.roles[0].id, 'admin')
  assert.equal(bot.user.role, undefined)
  await dispatchQQEvent(bot, { t: 'GROUP_BOT_PERMISSION_CHANGE', d })
  assert.equal(seen.length, 3)
})

test('group nudges emit OneBot-compatible notices and never dispatch the display text as a message', async t => {
  const bot = setup(t)
  // 使用实际的 Satori 事件分发，但不启动网络适配器。
  Object.defineProperty(bot.ctx.lifecycle, 'isActive', { value: true, configurable: true })
  const raw = [], notices = [], messages = [], pokes = []
  bot.ctx.on('qq/group-message-create', data => raw.push(data))
  bot.ctx.on('notice', s => notices.push(s))
  bot.ctx.on('notice/poke', s => pokes.push(s))
  bot.ctx.on('message', s => messages.push(s))
  const from = { id: 'u', member_openid: 'u', username: 'Alice', member_nickname: 'Nick' }
  const to = { id: 'bot-openid', member_openid: 'bot-openid', bot: true, is_you: true }
  const packet = message(from, {
    message_type: 104, content: 'Nick戳了戳你', nudge: { action: '戳一戳', from, to },
  })
  await dispatchQQEvent(bot, packet)
  assert.deepEqual(raw, [packet.d])
  assert.equal(notices.length, 1)
  assert.equal(messages.length, 0)
  const [s] = notices
  assert.deepEqual(pokes.map(p => p.sn), [s.sn])
  assert.deepEqual(s.onebot, {
    post_type: 'notice', notice_type: 'notify', sub_type: 'poke',
    self_id: bot.selfId, user_id: 'u', target_id: bot.selfId, group_id: 'g',
    time: Math.floor(s.timestamp / 1000),
  })
  assert.equal(s.type, 'notice')
  assert.equal(s.subtype, 'poke')
  assert.equal(s.userId, 'u')
  assert.equal(s.targetId, bot.selfId)
  assert.equal(s.channelId, 'g')
  assert.equal(s.guildId, 'g')
  assert.equal(s.isDirect, false)
  assert.equal(s.event.member.nick, 'Nick')
  assert.equal(s.event.user.name, 'Alice')
  assert.equal(s.timestamp, Date.parse(packet.d.timestamp))
  assert.equal(s.messageId, 'mid')
  assert.equal(s.qq.d.nudge.to.id, 'bot-openid')
  assert.equal(s.content, undefined)
  assert.equal(s.elements, undefined)

  await dispatchQQEvent(bot, message({}, { message_type: 104, content: '/help' }))
  assert.equal(raw.length, 2)
  assert.equal(notices.length, 1)
  assert.equal(messages.length, 0)
  await dispatchQQEvent(bot, message({}, { message_type: 0, content: 'Nick戳了戳你' }))
  assert.equal(messages.length, 1)
  assert.equal(messages[0].content, 'Nick戳了戳你')
  assert.equal(messages[0].onebot, undefined)
  assert.equal(pokes.length, 1)
  assert.equal(notices.length, 1)
})

test('C2C nudges preserve QQ IDs and support notice listeners without a group or is_you flag', async t => {
  const bot = setup(t)
  Object.defineProperty(bot.ctx.lifecycle, 'isActive', { value: true, configurable: true })
  const calls = [], sessions = []
  bot.ctx.on('internal/session', s => sessions.push(s.type))
  bot.ctx.on('notice', s => {
    if (s.subtype === 'poke' && String(s.onebot?.target_id) === s.selfId) calls.push(s)
  })
  const from = { user_openid: '1ABC', username: 'Alice' }
  const packet = message({}, {
    group_openid: undefined, author: from, message_type: 104,
    nudge: { from, to: { user_openid: 'bot-openid' }, action: '戳一戳' },
  })
  packet.t = 'C2C_MESSAGE_CREATE'
  await dispatchQQEvent(bot, packet)
  assert.deepEqual(sessions, ['internal', 'notice'])
  assert.equal(calls.length, 1)
  const [s] = calls
  assert.equal(s.platform, 'qq')
  assert.equal(s.userId, '1ABC')
  assert.equal(s.onebot.user_id, '1ABC')
  assert.equal(s.onebot.group_id, undefined)
  assert.equal(s.guildId, undefined)
  assert.equal(s.isDirect, true)
  assert.equal(s.channelId, 'private:1ABC')
  assert.equal(s.qq.d.nudge.to.user_openid, 'bot-openid')
  assert.equal(s.content, undefined)
  assert.equal(replyFields(s, s.channelId).msg_id, 'mid')
})

test('group AT nudges distinguish other bots, missing targets and the bot OpenID', async t => {
  const bot = setup(t)
  const packet = message({}, { message_type: 104, nudge: { to: { member_openid: 'other', bot: true } } })
  packet.t = 'GROUP_AT_MESSAGE_CREATE'
  const other = await adaptSession(bot, packet)
  assert.equal(other.subtype, 'poke')
  assert.equal(other.userId, 'u')
  assert.equal(other.targetId, 'other')
  assert.equal(other.elements, undefined)
  packet.d.nudge.to = { id: bot.selfOpenid }
  assert.equal((await adaptSession(bot, packet)).targetId, bot.selfId)
  packet.d.nudge.to = {}
  assert.equal(await adaptSession(bot, packet), undefined)
})

test('only buttons and menu interactions receive one automatic ACK per ID', async t => {
  const bot = setup(t)
  const ids = []
  bot.internal.acknowledgeInteraction = async id => { ids.push(id) }
  for (const type of [11, 11, 12, 13, 20]) {
    const p = { t: 'INTERACTION_CREATE', d: { id: String(type), type, chat_type: 2, user_openid: 'me',
      data: { resolved: { button_id: 'btn' } } } }
    await adaptSession(bot, p)
  }
  assert.deepEqual(ids, ['11', '12'])
})

test('concurrent private streams isolate IDs, index and final prompts', async t => {
  const bot = setup(t)
  const parts = []
  bot.internal.sendPrivateStreamMessage = async (_, data) => {
    parts.push(data)
    return { id: data.stream_msg_id || data.content_raw }
  }
  const session = await adaptSession(bot, message())
  const stream = bot.internal.sendPrivateStream.bind(bot.internal)
  await Promise.all([stream('u', ['a', 'b'], { session }), stream('u', 'c', { session, suggestions: ['more'] })])
  const a = parts.filter(p => p.content_raw === 'a' || p.stream_msg_id === 'a')
  const c = parts.filter(p => p.content_raw === 'c' || p.stream_msg_id === 'c')
  assert.deepEqual(a.map(p => p.input_state), [1, 1, 10])
  assert.deepEqual(c.map(p => p.input_state), [1, 11, 20])
  assert.deepEqual(c.map(p => p.index), [0, 1, 2])
  assert.deepEqual(parts.filter(p => p.suggest_prompt).map(p => p.input_state), [20])
  assert.equal(new Set(parts.map(p => p.msg_seq)).size, 6)
  await assert.rejects(stream('u', [], { session }))
})

test('rich message constraints and audio detection', () => {
  const card = { title: 'A', description: 'B', url: 'https://example.org', pic_url: 'https://example.org/a' }
  const parse = options => parseQQCardElement(h('qq:card', { type: 'tuwen', content: { ...card, ...options } }))
  assert.equal(parse({}).request.msg_type, 8)
  assert.throws(() => parse({ title: 'a'.repeat(51) }))
  assert.throws(() => parse({ url: 'http://example.org' }))
  assert.throws(() => checkSuggestions([{ text: ' '.repeat(2) }]))
  assert.throws(() => checkSuggestions([{ text: '字'.repeat(21) }]))
  assert.throws(() => checkSuggestions(Array(4).fill({ text: 'abc' })))
  assert.equal(groupAudioFormat(Buffer.from('RIFF0000WAVE')), 'wav')
  assert.equal(groupAudioFormat(Buffer.from('ID3')), 'mp3')
  assert.equal(groupAudioFormat(Buffer.from('#!SILK_V3')), undefined)
})

// Exercise the actual route definitions without network access.
function transport(t, handle) {
  const bot = setup(t)
  bot.prepareRequestAuthorization = async () => {}
  const http = async (url, config) => {
    const headers = new Headers()
    const data = await handle(url, config)
    if (data.err_code) throw { response: { data, headers } }
    return { data, headers }
  }
  http.config = { headers: {} }
  http.isError = error => !!error.response
  return new GroupInternal(bot, () => http)
}

test('duplicate sequence and active sends are never replayed', async t => {
  let calls = 0
  const api = transport(t, (_, { data }) => {
    calls++
    return { err_code: data.msg_id ? 40054005 : 50000001 }
  })
  const payload = { msg_id: 'source', msg_seq: 3 }
  await assert.rejects(api.sendMessage('g', payload))
  await assert.rejects(api.sendMessage('g', { content: 'hello' }))
  assert.equal(calls, 2)
  assert.equal(payload.msg_seq, 3)
})

test('bounded server retry reuses the same deduplication key', async t => {
  const bodies = []
  const api = transport(t, (_, { data }) => {
    bodies.push({ ...data })
    return bodies.length === 1 ? { err_code: 50000001 } : { id: 'ok' }
  })
  const payload = { msg_id: 'source', msg_seq: 3 }
  assert.equal((await api.sendMessage('g', payload)).id, 'ok')
  assert.deepEqual(bodies, [payload, payload])
})

test('announcements limit, opaque material cursor and private reference', async t => {
  const api = transport(t, (url, config) => {
    if (url.endsWith('/announces')) return config.params
    if (url.endsWith('/media-images')) return config.params
    if (url.endsWith('/stream_messages')) return { id: 'm', ext_info: { ref_idx: 'REFIDX_test' } }
    assert.fail('unexpected request')
  })
  assert.equal((await api.getGroupAnnouncements('g')).limit, 10)
  assert.equal((await api.getGroupAnnouncements('g', { limit: 51 })).limit, 50)
  assert.equal((await api.getMediaImages({ cursor: 'a/b+c=' })).cursor, 'a/b+c=')
  await api.sendPrivateStreamMessage('u', { msg_id: 'source', index: 0, input_state: 1, content_raw: 'A' })
  assert.equal(api.getQuoteReference('private:u', 'm'), 'REFIDX_test')
  assert.equal(api.getQuoteReference('g', 'm'), undefined)
  assert.throws(() => api.sendMessage('g', { suggest_prompt: [{ text: 'A' }] }))
  assert.throws(() => api.sendPrivateMessage('u', { msg_type: 8, suggest_prompt: [{ text: 'A' }] }))
  assert.throws(() => api.sendPrivateStreamMessage('u', { index: 1, input_state: 10 }))
})

test('an unapproved group lookup is cooled down and private info can still be queried', async t => {
  const bot = setup(t)
  let calls = 0
  bot.internal.getGroupMember = async () => {
    calls++
    throw { response: { data: { err_code: 40012010 } } }
  }
  bot.internal.getUserInfo = async u => ({ username: 'name-' + u, avatar: 'image', allow_proactive_msg: false })
  assert.equal((await bot.getUser('one', 'g')).name, 'name-one')
  assert.equal((await bot.getUser('two', 'g')).avatar, 'image')
  assert.equal(calls, 1)
})

test('event replies use outer IDs only for documented triggers', async t => {
  const bot = setup(t)
  for (const [type, allowed] of [['C2C_MSG_RECEIVE', true], ['C2C_MSG_REJECT', false],
    ['GROUP_BOT_RECV_SCOPE_CHANGE', true], ['GROUP_MSG_RECEIVE', false]]) {
    const d = { timestamp: Math.floor(Date.now() / 1000), openid: 'u', group_openid: 'g' }
    const session = await adaptSession(bot, { t: type, d, id: 'outer' })
    assert.equal(replyFields(session, session.channelId).event_id, allowed ? 'outer' : undefined)
  }
})

test('video attachments with video/mp4 content type decode to video elements', async t => {
  const bot = setup(t)
  const packet = message({}, {
    attachments: [
      { content_type: 'video/mp4', filename: 'clip.mp4', url: 'https://example.invalid/clip.mp4?a=1&b=2', size: 1024 },
      { content_type: 'video', filename: 'old.mp4', url: 'https://example.invalid/old.mp4', size: 1024 },
    ],
  })
  packet.t = 'GROUP_AT_MESSAGE_CREATE'
  const s = await adaptSession(bot, packet)
  const videos = s.elements.filter(e => e.type === 'video')
  assert.equal(videos.length, 2)
  assert.equal(videos[0].attrs.src, 'https://example.invalid/clip.mp4?a=1&b=2')
  assert.equal(videos[1].attrs.src, 'https://example.invalid/old.mp4')

  // 引用消息中的 video/mp4 附件同样保留
  const quoted = message({}, {
    content: 'gl -w clip.mp4',
    msg_elements: [{
      message_type: 0,
      content: '[消息内容]',
      attachments: [
        { content_type: 'video/mp4', filename: 'clip.mp4', url: 'https://example.invalid/clip.mp4?a=1&b=2', size: 1024 },
      ],
    }],
  })
  quoted.t = 'GROUP_AT_MESSAGE_CREATE'
  const s2 = await adaptSession(bot, quoted)
  const quotedVideos = s2.quote.elements.filter(e => e.type === 'video')
  assert.equal(quotedVideos.length, 1)
  assert.equal(quotedVideos[0].attrs.src, 'https://example.invalid/clip.mp4?a=1&b=2')
})

test('voice attachments keep original url and optional wav metadata', async t => {
  const bot = setup(t)
  const packet = message({}, {
    attachments: [
      {
        content_type: 'voice', filename: 'voice.mp3', url: 'https://example.invalid/voice.mp3', size: 4927,
        voice_wav_url: 'https://example.invalid/voice.wav', asr_refer_text: '你好',
      },
    ],
  })
  packet.t = 'GROUP_AT_MESSAGE_CREATE'
  const s = await adaptSession(bot, packet)
  const audio = s.elements.filter(e => e.type === 'audio')
  assert.equal(audio.length, 1)
  assert.equal(audio[0].attrs.src, 'https://example.invalid/voice.mp3')
  assert.equal(audio[0].attrs.wavUrl, 'https://example.invalid/voice.wav')
  assert.equal(audio[0].attrs.filename, 'voice.mp3')
  assert.equal(audio[0].attrs.size, 4927)
  assert.equal(audio[0].attrs.asr, '你好')

  // 缺省可选字段时不应出现字符串 "undefined"
  const bare = message({}, {
    attachments: [{ content_type: 'voice', filename: 'voice.mp3', url: 'https://example.invalid/voice.mp3', size: 4927 }],
  })
  bare.t = 'GROUP_AT_MESSAGE_CREATE'
  const s2 = await adaptSession(bot, bare)
  const bareAudio = s2.elements.filter(e => e.type === 'audio')
  assert.equal(bareAudio.length, 1)
  assert.equal(bareAudio[0].attrs.wavUrl, undefined)
  assert.equal(bareAudio[0].attrs.asr, undefined)
  assert.ok(!bareAudio[0].toString().includes('undefined'))
})

test('group and private media survive quotes and serialization without turning ASR into text', async t => {
  const bot = setup(t)
  const voice = {
    content_type: 'voice', filename: 'a.mp3', size: 0, url: 'https://example.invalid/a?a=1&b=2',
    voice_wav_url: 'https://example.invalid/w?a=1&b=2', asr_refer_text: '测试 & "引用" <at id="u"/>',
  }
  const video = { content_type: 'video/mp4', filename: 'b.mp4', url: 'https://example.invalid/b?a=1&b=2' }
  for (const type of ['GROUP_MESSAGE_CREATE', 'GROUP_AT_MESSAGE_CREATE', 'C2C_MESSAGE_CREATE']) {
    const packet = message({}, {
      content: '', attachments: [voice, video],
      msg_elements: [{ attachments: [video, voice] }],
    })
    packet.t = type
    if (type === 'GROUP_AT_MESSAGE_CREATE') {
      packet.d.content = '<@me>'
      packet.d.mentions = [{ scope: 'single', member_openid: 'me', is_you: true }]
    }
    if (type === 'C2C_MESSAGE_CREATE') {
      delete packet.d.group_openid
      packet.d.author = { user_openid: 'u' }
    }
    const session = await adaptSession(bot, packet)
    for (const msg of [session, session.quote]) {
      const types = msg === session ? ['audio', 'video'] : ['video', 'audio']
      if (msg === session && type === 'GROUP_AT_MESSAGE_CREATE') types.unshift('at')
      assert.equal(msg.elements.find(e => e.type === 'audio').attrs.size, 0)
      for (const nodes of [msg.elements, h.parse(msg.content)]) {
        assert.deepEqual(nodes.map(e => e.type), types)
        const audio = nodes.find(e => e.type === 'audio')
        assert.equal(audio.attrs.src, voice.url)
        assert.equal(audio.attrs.wavUrl, voice.voice_wav_url)
        assert.equal(audio.attrs.asr, voice.asr_refer_text)
        assert.equal(nodes.find(e => e.type === 'video').attrs.src, video.url)
      }
    }
  }
})

test('C2C quotes without a video attachment keep the reference and never invent a URL', async t => {
  const bot = setup(t)
  const packet = message({}, {
    group_openid: undefined, author: { user_openid: 'u' }, message_type: 103,
    msg_elements: [{ message_type: 103, msg_idx: 'REFIDX_original' }],
    message_scene: { ext: ['ref_msg_idx=REFIDX_original', 'msg_idx=REFIDX_current'] },
  })
  packet.t = 'C2C_MESSAGE_CREATE'
  const s = await adaptSession(bot, packet)
  assert.equal(s.quote.id, 'REFIDX_original')
  assert.equal(s.quote.elements, undefined)
  assert.equal(s.content, 'hello')
})

test('bare voice and other attachments keep their original semantics', async t => {
  const bot = setup(t)
  const url = 'https://example.invalid/file'
  const attachments = [
    { content_type: 'voice', url, filename: '', voice_wav_url: '', asr_refer_text: '' },
    { content_type: 'file', url, filename: 'a.txt' },
    { content_type: 'unknown', url },
    { content_type: 'image/png', url },
  ]
  const s = await adaptSession(bot, message({}, { content: '', attachments, msg_elements: [{ attachments }] }))
  for (const nodes of [s.elements, s.quote.elements]) {
    assert.deepEqual(nodes.map(e => e.type), ['audio', 'file', 'img'])
    assert.deepEqual(nodes[0].attrs, { src: url })
    assert.equal(nodes[1].attrs.filename, 'a.txt')
    assert.equal(nodes[2].attrs.src, url)
  }
})
