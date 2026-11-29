import { io } from "socket.io-client";
import { getSocketUrl } from "@/lib/apiBase";

let sharedSocket = null;

export function getSocket() {
  if (typeof window === "undefined") return null;
  if (!sharedSocket) {
    sharedSocket = io(getSocketUrl(), {
      path: "/socket.io",
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return sharedSocket;
}
