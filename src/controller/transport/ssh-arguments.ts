export type SshSettings = { target: string; port?: number; identityFile?: string };

export function sshArguments(
  ssh: SshSettings,
  controlPath: string,
  mode: "batch" | "login",
): string[] {
  const arguments_ = ["-T"];
  if (mode === "batch") {
    arguments_.push("-o", "BatchMode=yes");
  }
  arguments_.push(
    "-o",
    "ConnectTimeout=10",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=3",
    "-o",
    "ForwardAgent=no",
    "-o",
    "ForwardX11=no",
    "-o",
    "ClearAllForwardings=yes",
    "-o",
    "PermitLocalCommand=no",
    "-o",
    "ControlMaster=auto",
    "-o",
    "ControlPersist=600",
    "-o",
    `ControlPath=${controlPath}`,
  );
  if (ssh.port !== undefined) {
    arguments_.push("-p", String(ssh.port));
  }
  if (ssh.identityFile !== undefined) {
    arguments_.push("-i", ssh.identityFile);
  }
  arguments_.push("--", ssh.target);
  return arguments_;
}
