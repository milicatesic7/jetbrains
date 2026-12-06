import assert from "node:assert/strict";
import test from "node:test";
import { createRoomUrl, getRoomCodeFromSearch, needsProfileForRoomJoin } from "../client/room-link.js";

test("QR room links use the current origin and include the PyCharm island and room", () => {
  assert.equal(
    createRoomUrl("https://valley.example:8443", "PY42"),
    "https://valley.example:8443/?island=pycharm&room=PY42",
  );
});

test("room codes are extracted and normalized from QR query strings", () => {
  assert.equal(getRoomCodeFromSearch("?island=pycharm&room=py42"), "PY42");
  assert.equal(getRoomCodeFromSearch("?room=bad"), "");
});

test("only first-time QR visitors without a profile or passport need profile setup", () => {
  assert.equal(needsProfileForRoomJoin({ roomCode: "PY42" }), true);
  assert.equal(needsProfileForRoomJoin({ roomCode: "PY42", profile: { nickname: "Ada" } }), false);
  assert.equal(needsProfileForRoomJoin({ roomCode: "PY42", hasPassport: true }), false);
  assert.equal(needsProfileForRoomJoin({ roomCode: "PY42", session: { roomCode: "PY42" } }), false);
  assert.equal(needsProfileForRoomJoin({ roomCode: "", hasPassport: false }), false);
});