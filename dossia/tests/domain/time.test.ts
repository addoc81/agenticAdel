import { describe, expect, test } from "vitest";
import { addDays, atLocal, localDate } from "@/lib/domain/time";

describe("atLocal", () => {
  test("Paris, jour du passage à l'heure d'été", () => {
    expect(atLocal("2027-03-28", "07:00", "Europe/Paris")).toBe("2027-03-28T05:00:00.000Z");
  });
  test("Paris, la veille (heure d'hiver)", () => {
    expect(atLocal("2027-03-27", "07:00", "Europe/Paris")).toBe("2027-03-27T06:00:00.000Z");
  });
  test("Martinique (UTC-4, pas d'heure d'été)", () => {
    expect(atLocal("2027-01-10", "07:00", "America/Martinique")).toBe("2027-01-10T11:00:00.000Z");
  });
});

test("localDate convertit un instant UTC en date locale", () => {
  expect(localDate("2027-01-10T03:30:00.000Z", "America/Martinique")).toBe("2027-01-09");
});

test("addDays traverse les mois", () => {
  expect(addDays("2027-01-30", 3)).toBe("2027-02-02");
  expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
});
