import { describe, expect, it, mock } from "bun:test";

import { extractBracketedPastePayload, pasteTextIntoRemotePane } from "./paste.ts";

describe("remote paste helpers", () => {
  it("extracts exact bracketed paste payloads", () => {
    expect(extractBracketedPastePayload("\x1b[200~hello\x1b[201~")).toBe("hello");
    expect(extractBracketedPastePayload("x\x1b[200~hello\x1b[201~")).toBeNull();
    expect(extractBracketedPastePayload("\x1b[200~hello\x1b[201~x")).toBeNull();
  });

  it("loads paste text through remote tmux stdin before pasting into the pane", async () => {
    const runRemoteShellCommand = mock(async () => ({ exitCode: 0, stderr: "", stdout: "" }));
    const sendCommand = mock(async () => "");

    await pasteTextIntoRemotePane(
      {
        runRemoteShellCommand,
        sendCommand,
      },
      "%77",
      "hello\n';\x1b[31mworld",
      { bufferName: "hmx-paste-test" },
    );

    expect(runRemoteShellCommand).toHaveBeenCalledWith(
      ["tmux", "-L", "honeymux", "load-buffer", "-b", "hmx-paste-test", "-"],
      { stdin: "hello\n';\x1b[31mworld" },
    );
    expect(sendCommand).toHaveBeenCalledWith("paste-buffer -p -d -b 'hmx-paste-test' -t '%77'");
  });

  it("deletes the temporary paste buffer if pasting fails", async () => {
    const error = new Error("pane missing");
    const runRemoteShellCommand = mock(async () => ({ exitCode: 0, stderr: "", stdout: "" }));
    const sendCommand = mock(async (cmd: string) => {
      if (cmd.startsWith("paste-buffer")) throw error;
      return "";
    });

    await expect(
      pasteTextIntoRemotePane(
        {
          runRemoteShellCommand,
          sendCommand,
        },
        "%77",
        "hello",
        { bufferName: "hmx-paste-test" },
      ),
    ).rejects.toThrow(error);

    expect(sendCommand).toHaveBeenCalledWith("delete-buffer -b 'hmx-paste-test'");
  });

  it("surfaces remote tmux load-buffer failures", async () => {
    const runRemoteShellCommand = mock(async () => ({ exitCode: 1, stderr: "no server", stdout: "" }));
    const sendCommand = mock(async () => "");

    await expect(
      pasteTextIntoRemotePane(
        {
          runRemoteShellCommand,
          sendCommand,
        },
        "%77",
        "hello",
        { bufferName: "hmx-paste-test" },
      ),
    ).rejects.toThrow("remote tmux load-buffer failed: no server");

    expect(sendCommand).not.toHaveBeenCalled();
  });
});
