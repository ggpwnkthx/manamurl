export const ENGINE_TEXTS: {
  podman: Record<"container" | "volume" | "network" | "image" | "object", string>;
  docker: Record<"container" | "volume" | "network" | "image" | "object", string>;
  noService: string;
} = {
  podman: {
    container: 'Error: no such container "x"',
    volume: 'Error: no such volume "x"',
    network: "Error: network x: network not found",
    image: "Error: x: image not known",
    object: 'Error: no such object: "x"',
  },
  docker: {
    container: "Error response from daemon: No such container: x",
    volume: "Error response from daemon: get x: no such volume",
    network: "Error response from daemon: network x not found",
    image: "Error response from daemon: No such image: x",
    object: "Error: No such object: x",
  },
  noService:
    "Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?",
};
