import { describe, it, expect } from "vitest";
import { parseMrz } from "./mrz";

describe("parseMrz", () => {
  it("parses a standard TD3 passport MRZ", () => {
    const text = `P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<
L898902C36UTO7408122F1204159ZE184226B<<<<<10`;
    const r = parseMrz(text);
    expect(r).not.toBeNull();
    expect(r!.number).toBe("L898902C3");
    expect(r!.expiry).toBe("2012-04-15");
    expect(r!.birth).toBe("1974-08-12");
    expect(r!.nationality).toBe("UTO");
  });

  it("tolerates surrounding noise lines", () => {
    const text = `PASSPORT\nsome header\nP<GBRSMITH<<JOHN<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n1234567897GBR8001014M3012315<<<<<<<<<<<<<<04\nfooter`;
    const r = parseMrz(text);
    expect(r!.number).toBe("123456789");
    expect(r!.expiry).toBe("2030-12-31");
  });

  it("returns null when there is no MRZ", () => {
    expect(parseMrz("just some random text\nwith no machine zone")).toBeNull();
  });
});
