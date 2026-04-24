import { randomBytes } from "node:crypto";

import { quoteTmuxArg } from "../tmux/escape.ts";

const BRACKETED_PASTE_START = "\x1b[200~";
const BRACKETED_PASTE_END = "\x1b[201~";
const REMOTE_TMUX_SERVER_NAME = "honeymux";

export interface RemotePasteClient {
  runRemoteShellCommand(
    argv: string[],
    options?: { stdin?: string },
  ): Promise<{ exitCode: number; stderr: string; stdout: string }>;
  sendCommand(cmd: string): Promise<string>;
}

interface PasteTextIntoRemotePaneOptions {
  bufferName?: string;
}

export function extractBracketedPastePayload(data: string): null | string {
  if (!data.startsWith(BRACKETED_PASTE_START) || !data.endsWith(BRACKETED_PASTE_END)) return null;
  return data.slice(BRACKETED_PASTE_START.length, data.length - BRACKETED_PASTE_END.length);
}

export async function pasteTextIntoRemotePane(
  client: RemotePasteClient,
  remotePaneId: string,
  text: string,
  options: PasteTextIntoRemotePaneOptions = {},
): Promise<void> {
  const bufferName = options.bufferName ?? `hmx-paste-${randomBytes(8).toString("hex")}`;
  const loadResult = await client.runRemoteShellCommand(
    ["tmux", "-L", REMOTE_TMUX_SERVER_NAME, "load-buffer", "-b", bufferName, "-"],
    { stdin: text },
  );

  if (loadResult.exitCode !== 0) {
    const detail = loadResult.stderr ? `: ${loadResult.stderr}` : "";
    throw new Error(`remote tmux load-buffer failed${detail}`);
  }

  const quotedBufferName = quoteTmuxArg("bufferName", bufferName);
  try {
    await client.sendCommand(
      `paste-buffer -p -d -b ${quotedBufferName} -t ${quoteTmuxArg("remotePaneId", remotePaneId)}`,
    );
  } catch (err) {
    await client.sendCommand(`delete-buffer -b ${quotedBufferName}`).catch(() => {});
    throw err;
  }
}
