import { expect, test } from "vitest";
import type { Appointment } from "@/lib/domain/types";
import { occurrencesBetween } from "@/lib/domain/recurrence";

const TZ = "America/Martinique";
const base: Appointment = {
  id: "a1", title: "RDV", startsAt: "2027-01-04T13:00:00.000Z", endsAt: null, allDay: false,
  location: null, contact: null, notes: null, space: "perso", important: false,
  recurrence: null, dossierId: null, customReminders: [],
};

test("hebdomadaire : 4 occurrences en janvier 2027", () => {
  const a = { ...base, recurrence: { freq: "weekly" as const, interval: 1, until: null } };
  const occ = occurrencesBetween(a, "2027-01-01", "2027-01-31", TZ);
  expect(occ).toHaveLength(4);
  expect(occ[0]).toBe("2027-01-04T13:00:00.000Z");
  expect(occ[3]).toBe("2027-01-25T13:00:00.000Z");
});

test("mensuel le 31 : février sauté, mars présent", () => {
  const a = { ...base, startsAt: "2027-01-31T13:00:00.000Z", recurrence: { freq: "monthly" as const, interval: 1, until: null } };
  const occ = occurrencesBetween(a, "2027-01-01", "2027-03-31", TZ);
  expect(occ).toEqual(["2027-01-31T13:00:00.000Z", "2027-03-31T13:00:00.000Z"]);
});

test("non récurrent hors plage : aucune occurrence", () => {
  expect(occurrencesBetween(base, "2027-02-01", "2027-02-28", TZ)).toEqual([]);
});

test("non récurrent dans la plage : une occurrence", () => {
  expect(occurrencesBetween(base, "2027-01-04", "2027-01-04", TZ)).toEqual(["2027-01-04T13:00:00.000Z"]);
});

test("la date de fin (until) est respectée", () => {
  const a = { ...base, recurrence: { freq: "weekly" as const, interval: 1, until: "2027-01-11" } };
  expect(occurrencesBetween(a, "2027-01-01", "2027-01-31", TZ)).toHaveLength(2);
});

test("l'heure locale est conservée à travers le changement d'heure (Paris)", () => {
  const a = { ...base, startsAt: "2027-03-22T08:00:00.000Z" /* 09:00 Paris */, recurrence: { freq: "weekly" as const, interval: 1, until: null } };
  const occ = occurrencesBetween(a, "2027-03-22", "2027-03-31", "Europe/Paris");
  expect(occ).toEqual(["2027-03-22T08:00:00.000Z", "2027-03-29T07:00:00.000Z"]);
});
