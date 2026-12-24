// The first entry is also the migration default for a pre-privacy profile.
export const privacyFields = {
  presenceVisibility:["Presence",["friends","everyone","hidden"],["Friends","Everyone","Appear offline"]],
  defaultRoomJoin:["Default room access",["open_friends","public","invite_only"],["Friends","Public","Invite only"]],
  allowInvitesFrom:["Match invitations",["friends","everyone","nobody"]],
  voicePrivacy:["Voice chat",["team","everyone","friends","muted"]],
  showPublicHandle:["Show public handle", [false,true],["Off","On"]],
  allowSpectators:["Allow spectators",[true,false],["On","Off"]],
};
export const privacyRules = Object.fromEntries(Object.entries(privacyFields).map(([key,[,values]])=>[key,v=>values.includes(v)]));
export function privacyOf(settings) {
  return Object.fromEntries(Object.entries(privacyFields).map(([key,[,values]])=>
    [key,privacyRules[key](settings?.[key]) ? settings[key] : values[0]]));
}

// Only the BotBento host knows the contact graph. Never relay a raw room
// record, a URL, a chat card or identity from the arcade to presence.
export function presenceMessage(state, settings, room) {
  if (settings?.presenceVisibility==="hidden" || !["lobby","playing","idle"].includes(state)) return null;
  if (room && (room.hasPasscode || !["public","open"].includes(room.visibility))) return null;
  if (state==="playing" && !room) return null;
  const open=!!room?.open && settings?.defaultRoomJoin!=="invite_only";
  return {type:"botbento.arcade.presence.v1",game:"blockzero",state,
    roomId:open?room.roomId:null,map:room?.map??null,mode:room?.mode??null,
    visibility:room?.visibility??null,open,humanCount:room?.humanCount??0,maxPlayers:room?.maxPlayers??0};
}

export function defaultVisibility(join) {
  return join==="invite_only"?"private":join==="open_friends"?"open":"public";
}
