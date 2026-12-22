import * as QQ from '../types';
import { GroupInternal } from '.';
import { checkSuggestions } from '../message/suggestions';
import type { QQBot } from '../bot';

declare module './internal' {
  interface GroupInternal
  {
    sendMessage(channel_id: string, data: Omit<QQ.Message.Request, 'suggest_prompt'>): Promise<QQ.Message.SendResponse>;
    sendPrivateStreamMessage(openid: string, data: QQ.Message.PrivateStreamRequest): Promise<{
      id: string; timestamp: string; ext_info?: { ref_idx?: string; };
    }>;
    sendPrivateMessage(openid: string, data: QQ.Message.Request): Promise<QQ.Message.SendResponse>;
    sendFilePrivate(openid: string, data: QQ.Message.File.Request): Promise<QQ.Message.File.Response>;
    sendFileGuild(group_openid: string, data: QQ.Message.File.Request): Promise<QQ.Message.File.Response>;
    completeUploadPrivate(openid: string, data: QQ.Message.File.CompleteUploadRequest): Promise<QQ.Message.File.Response>;
    completeUploadGuild(group_openid: string, data: QQ.Message.File.CompleteUploadRequest): Promise<QQ.Message.File.Response>;
    uploadPreparePrivate(openid: string, data: QQ.Message.File.UploadPrepareRequest): Promise<QQ.Message.File.UploadPrepareResponse>;
    uploadPartFinishPrivate(openid: string, data: QQ.Message.File.UploadPartFinishRequest): Promise<any>;
    uploadPrepareGuild(group_openid: string, data: QQ.Message.File.UploadPrepareRequest): Promise<QQ.Message.File.UploadPrepareResponse>;
    uploadPartFinishGuild(group_openid: string, data: QQ.Message.File.UploadPartFinishRequest): Promise<any>;
    acknowledgeInteraction(interaction_id: string, data: {
      code: number;
    }): Promise<any>;
    getGateway(): Promise<QQ.GetGatewayResponse>;
    getGatewayBot(): Promise<QQ.GetGatewayBotResponse>;
    deleteMessage(openid: string, message_id: string): Promise<any>;
    deletePrivateMessage(userid: string, message_id: string): Promise<any>;
    getUserInfo(user_openid: string): Promise<QQ.UserInfo>;
    getGroupInfo(group_openid: string): Promise<QQ.GroupInfo>;
    getGroupAnnouncements(group_openid: string, params?: { cursor?: string; limit?: number; }): Promise<{
      announces: QQ.GroupAnnouncement[];
      next_cursor?: string;
    }>;
    getCachedBotGroupState(group_openid: string): Promise<QQ.BotGroupState>;
    getBotGroupState(group_openid: string): Promise<QQ.BotGroupState>;
    getGroupMembers(group_openid: string, params?: Partial<{
      cursor: string;
    }>): Promise<QQ.GroupMemberList>;
    getGroupMember(group_openid: string, member_openid: string): Promise<QQ.GroupMember>;
    batchRemoveGroupMembers(group_openid: string, data: QQ.BatchRemoveGroupMembersRequest): Promise<QQ.BatchRemoveGroupMembersResponse>;
    getGroupMemberBlacklist(group_openid: string, params?: Partial<{
      cursor: string;
      limit: number;
    }>): Promise<QQ.GroupMemberBlacklist>;
    modifyGroupMemberBlacklist(group_openid: string, data: QQ.ModifyGroupMemberBlacklistRequest): Promise<QQ.ModifyGroupMemberBlacklistResponse>;
    getJoinRequestList(group_openid: string, params?: Partial<{
      cursor: string;
      limit: number;
    }>): Promise<QQ.JoinRequestList>;
    approveJoinRequest(group_openid: string, member_openid: string, data: QQ.ApprovalJoinRequestRequest): Promise<{}>;
    getRestrictChatSetting(group_openid: string): Promise<QQ.RestrictChatSetting>;
    setRestrictChatSetting(group_openid: string, data: QQ.SetRestrictChatSettingRequest): Promise<{}>;
    getJoinApprovalStrategyList(params?: Partial<{
      cursor: string;
      limit: number;
    }>): Promise<QQ.JoinApprovalStrategyList>;
    createJoinApprovalStrategy(data: QQ.CreateJoinApprovalStrategyRequest): Promise<QQ.CreateJoinApprovalStrategyResponse>;
    modifyJoinApprovalStrategy(strategy_id: string, data: QQ.ModifyJoinApprovalStrategyRequest): Promise<QQ.ModifyJoinApprovalStrategyResponse>;
    deleteJoinApprovalStrategy(strategy_id: string): Promise<{}>;
    executeJoinApprovalStrategy(strategy_id: string): Promise<{}>;
    modifyJoinApprovalStrategyWhitelist(strategy_id: string, data: QQ.ModifyJoinApprovalStrategyWhitelistRequest): Promise<QQ.ModifyJoinApprovalStrategyWhitelistResponse>;
    getMenu(): Promise<QQ.MenuResponse>;
    setMenu(data: {
      menu: QQ.Menu;
    }): Promise<{
      version: number;
    }>;
    getPanels(params: Partial<{
      scope: QQ.PanelScope;
      cursor: string;
      limit: number;
    }>): Promise<QQ.PanelListResponse>;
    createPanel(data: QQ.CreatePanelRequest): Promise<QQ.CreatePanelResponse>;
    getPanel(panel_id: string): Promise<QQ.PanelRecord>;
    modifyPanel(panel_id: string, data: {
      panel: QQ.Panel;
    }): Promise<{
      version: number;
    }>;
    deletePanel(panel_id: string): Promise<{}>;
    modifyPanelTarget(panel_id: string, data: QQ.ModifyPanelTargetRequest): Promise<{}>;
    generateUrlLink(data: QQ.GenerateUrlLinkRequest): Promise<QQ.GenerateUrlLinkResponse>;
  }
}

GroupInternal.define(false, {
  '/v2/groups/{channel.id}/messages': {
    POST: 'sendMessage',
  },
  '/v2/groups/{channel.id}/messages/{message.id}': {
    DELETE: 'deleteMessage',
  },
  '/v2/users/{user.id}/stream_messages': {
    POST: 'sendPrivateStreamMessage',
  },
  '/v2/users/{user.id}/messages': {
    POST: 'sendPrivateMessage',
  },
  '/v2/users/{user.id}/messages/{message.id}': {
    DELETE: 'deletePrivateMessage',
  },
  '/v2/users/{user.id}/files': {
    POST: ['sendFilePrivate', 'completeUploadPrivate'],
  },
  '/v2/groups/{channel.id}/files': {
    POST: ['sendFileGuild', 'completeUploadGuild'],
  },
  '/v2/users/{user.id}/upload_prepare': {
    POST: 'uploadPreparePrivate',
  },
  '/v2/users/{user.id}/upload_part_finish': {
    POST: 'uploadPartFinishPrivate',
  },
  '/v2/groups/{channel.id}/upload_prepare': {
    POST: 'uploadPrepareGuild',
  },
  '/v2/groups/{channel.id}/upload_part_finish': {
    POST: 'uploadPartFinishGuild',
  },
  '/gateway': {
    GET: 'getGateway',
  },
  '/gateway/bot': {
    GET: 'getGatewayBot',
  },
  '/v2/users/{user.openid}/info': {
    GET: 'getUserInfo',
  },
  '/v2/groups/{group.openid}/info': {
    GET: 'getGroupInfo',
  },
  '/v2/groups/{group.openid}/announces': {
    GET: 'getGroupAnnouncements',
  },
  '/v2/groups/{group.openid}/bot_state': {
    GET: 'getBotGroupState',
  },
  '/v2/groups/{group.openid}/members': {
    GET: 'getGroupMembers',
  },
  '/v2/groups/{group.openid}/members/{member.openid}': {
    GET: 'getGroupMember',
  },
  '/v2/groups/{group.openid}/batch_remove_members': {
    POST: 'batchRemoveGroupMembers',
  },
  '/v2/groups/{group.openid}/member_blacklist': {
    GET: 'getGroupMemberBlacklist',
    POST: 'modifyGroupMemberBlacklist',
  },
  '/v2/groups/{group.openid}/join_request_list': {
    GET: 'getJoinRequestList',
  },
  '/v2/groups/{group.openid}/approval_join_request/{member.openid}': {
    POST: 'approveJoinRequest',
  },
  '/v2/groups/{group.openid}/restrict_chat_setting': {
    GET: 'getRestrictChatSetting',
    POST: 'setRestrictChatSetting',
  },
  '/v2/groups/join_approval_strategy': {
    GET: 'getJoinApprovalStrategyList',
    POST: 'createJoinApprovalStrategy',
  },
  '/v2/groups/join_approval_strategy/{strategy.id}': {
    PATCH: 'modifyJoinApprovalStrategy',
    DELETE: 'deleteJoinApprovalStrategy',
  },
  '/v2/groups/join_approval_strategy/{strategy.id}/execute': {
    POST: 'executeJoinApprovalStrategy',
  },
  '/v2/groups/join_approval_strategy/{strategy.id}/whitelist_users': {
    POST: 'modifyJoinApprovalStrategyWhitelist',
  },
  '/v2/menu': {
    GET: 'getMenu',
    PUT: 'setMenu',
  },
  '/v2/panels': {
    GET: 'getPanels',
    POST: 'createPanel',
  },
  '/v2/panels/{panel.id}': {
    GET: 'getPanel',
    PUT: 'modifyPanel',
    DELETE: 'deletePanel',
  },
  '/v2/panels/{panel.id}/target': {
    PUT: 'modifyPanelTarget',
  },
  '/v2/generate_url_link': {
    POST: 'generateUrlLink',
  },
});

// fxxk tencent
GroupInternal.define(false, {
  '/interactions/{interaction.id}': {
    PUT: 'acknowledgeInteraction',
  },
}, { responseType: 'text' });

const originalGetJoinRequestList = GroupInternal.prototype.getJoinRequestList;

// 拉取申请列表时同步登记，保证后续可以直接用 join_request_id 调用通用审批接口
GroupInternal.prototype.getJoinRequestList = async function (this: GroupInternal, group_openid: string, params?: Partial<{
  cursor: string;
  limit: number;
}>)
{
  const result = await originalGetJoinRequestList.call(this, group_openid, params);
  const bot = this.getBot() as QQBot;
  for (const item of result.list ?? [])
  {
    bot.registerJoinRequest(group_openid, item.member_openid, item.join_request_id);
  }
  return result;
};

const sendGroup = GroupInternal.prototype.sendMessage;
const sendDirect = GroupInternal.prototype.sendPrivateMessage;

GroupInternal.prototype.sendMessage = function (this: GroupInternal, target, data)
{
  if ('suggest_prompt' in data && data.suggest_prompt != null) throw new Error('自动建议仅支持 QQ 单聊');
  return sendGroup.call(this, target, data);
};

GroupInternal.prototype.sendPrivateMessage = function (this: GroupInternal, target, data)
{
  if (data.suggest_prompt != null)
  {
    if (data.msg_type !== QQ.Message.Type.TEXT && data.msg_type !== QQ.Message.Type.MARKDOWN)
      throw new Error('自动建议仅支持单聊文本和 Markdown');
    checkSuggestions(data.suggest_prompt);
  }
  return sendDirect.call(this, target, data);
};

const queryAnnouncements = GroupInternal.prototype.getGroupAnnouncements;

GroupInternal.prototype.getGroupAnnouncements = function (this: GroupInternal, groupId, params = {})
{
  const limit = Math.min(50, Math.max(1, Math.trunc(params.limit || 10)));
  return queryAnnouncements.call(this, groupId, { cursor: params.cursor, limit });
};

GroupInternal.prototype.getCachedBotGroupState = function (this: GroupInternal, groupId)
{
  const bot = this.getBot() as QQBot;
  return bot.groupStateCache.getOrLoad(groupId, () => this.getBotGroupState(groupId));
};
