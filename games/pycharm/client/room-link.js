export function getRoomCodeFromSearch(search) {
  const roomCode = new URLSearchParams(search).get("room")?.trim().toUpperCase() || "";
  return /^[A-Z0-9]{4}$/.test(roomCode) ? roomCode : "";
}

export function createRoomUrl(origin, roomCode, pathname = "/") {
  const url = new URL(pathname, origin);
  url.searchParams.set("island", "pycharm");
  url.searchParams.set("room", roomCode);
  return url.toString();
}

export function needsProfileForRoomJoin({ roomCode, profile, hasPassport, session }) {
  return Boolean(roomCode && !profile?.nickname?.trim() && !hasPassport && !session);
}