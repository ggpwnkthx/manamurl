import { expect, test } from "bun:test";
import { parseRequestHead } from "./request-head";

test("EGR-34: other forms are refused", () => {
  const heads = [
    "GET ftp://a/ HTTP/1.1\r\nHost: a\r\n\r\n",
    "OPTIONS * HTTP/1.1\r\nHost: a\r\n\r\n",
    "GET http://u:p@a/ HTTP/1.1\r\nHost: a\r\n\r\n",
    "CONNECT a:0 HTTP/1.1\r\nHost: a:0\r\n\r\n",
    "CONNECT a:70000 HTTP/1.1\r\nHost: a:70000\r\n\r\n",
    "CONNECT a:x HTTP/1.1\r\nHost: a:x\r\n\r\n",
    "GET http://a/ HTTP/1.1\r\nabc\r\n\r\n",
    "GET http://a/ HTTP/1.1\nHost: a\n\n",
    "GET http://a/ HTTP/1.1\r\nHost: a",
    "GET http://a/ HTTP/1.1\r\nX: a\u001bb\r\n\r\n",
  ];
  for (const head of heads) {
    const result = parseRequestHead(head);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_request");
    }
  }
});

test("EGR-33: a full address gives its destination", () => {
  const ordinary = parseRequestHead(
    "GET http://example.org/page?x=1 HTTP/1.1\r\nHost: example.org\r\n\r\n",
  );
  expect(ordinary.kind).toBe("success");
  if (ordinary.kind === "success") {
    expect(ordinary.value).toEqual({
      method: "GET",
      destination: { host: "example.org", port: 80 },
      path: "/page?x=1",
      headers: [["Host", "example.org"]],
      tunnel: false,
    });
  }

  const ipv6 = parseRequestHead(
    "GET http://[2001:200::1]:8080/ HTTP/1.1\r\nHost: [2001:200::1]:8080\r\n\r\n",
  );
  expect(ipv6.kind).toBe("success");
  if (ipv6.kind === "success") {
    expect(ipv6.value.destination).toEqual({ host: "2001:200::1", port: 8080 });
    expect(ipv6.value.path).toBe("/");
  }

  const tunnel = parseRequestHead(
    "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
  );
  expect(tunnel.kind).toBe("success");
  if (tunnel.kind === "success") {
    expect(tunnel.value.tunnel).toBe(true);
    expect(tunnel.value.destination.port).toBe(443);
    expect(tunnel.value.path).toBe("");
  }
});
