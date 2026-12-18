import { describe, expect, it } from "vitest";
import { isDisallowedIp, resolvePublicAddresses } from "@/lib/server/ip-guard";

describe("isDisallowedIp", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.0.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a00:1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::1",
    "::127.0.0.1",
    "[::1]",
  ])("blocks %s", (ip) => {
    expect(isDisallowedIp(ip)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34",
    "172.32.0.1",
    "2606:4700:4700::1111",
    "::ffff:8.8.8.8",
    "2001:4860:4860::8888",
  ])("allows %s", (ip) => {
    expect(isDisallowedIp(ip)).toBe(false);
  });

  it("rejects hostnames that are obviously local without DNS", async () => {
    await expect(resolvePublicAddresses("localhost")).rejects.toThrow(
      /blocked/,
    );
    await expect(resolvePublicAddresses("printer.local")).rejects.toThrow(
      /blocked/,
    );
    await expect(resolvePublicAddresses("127.0.0.1")).rejects.toThrow(
      /blocked/,
    );
  });
});
