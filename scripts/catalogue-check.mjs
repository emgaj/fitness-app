// Catalogue check: proves the catalogue a signed-in person can read meets the coverage bar and data rules
// in context/foundation/video-catalogue-rubric.md, so a gap is found here rather than inside S-02.
// Uses the publishable key only, so row-level security is active. Run against local Supabase:
//   node --env-file=.env scripts/catalogue-check.mjs
// Requires email confirmations disabled so signUp returns a usable session immediately.

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const password = "Catalogue-Check-Passw0rd!";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const types = ["cardio", "strength"];
const intensities = ["light", "moderate", "intense"];
const minimumPerSlot = 3;

let failed = 0;

function report(name, ok, details = []) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed++;
    for (const detail of details) {
      console.log(`      ${detail}`);
    }
  }
}

function duplicates(values) {
  const seen = new Set();
  const repeated = new Set();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated];
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("SUPABASE_URL and SUPABASE_KEY must be set (see .env.example).");
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data: signUp, error: signUpError } = await supabase.auth.signUp({
    email: `catalogue-check-${runId}@example.com`,
    password,
  });
  if (signUpError || !signUp.session) {
    console.error(`Could not sign up a throwaway user: ${signUpError?.message ?? "no session returned"}`);
    console.error("Is local Supabase running with email confirmations disabled?");
    process.exit(1);
  }

  const { data: trainers, error: trainersError } = await supabase.from("trainers").select("id, display_name");
  const { data: videos, error: videosError } = await supabase
    .from("videos")
    .select("id, trainer_id, url, duration_minutes, type, intensity, high_impact")
    .eq("is_active", true);

  report("A signed-in person can read trainers", !trainersError && trainers.length > 0, [
    trainersError ? `${trainersError.message} (${trainersError.code})` : "no trainer rows",
  ]);
  report("A signed-in person can read active videos", !videosError && videos.length > 0, [
    videosError ? `${videosError.message} (${videosError.code})` : "no active video rows",
  ]);
  if (trainersError || videosError || trainers.length === 0 || videos.length === 0) {
    process.exit(1);
  }

  const tally = [];
  for (const type of types) {
    for (const intensity of intensities) {
      const inSlot = videos.filter((video) => video.type === type && video.intensity === intensity);
      const impactSafe = inSlot.filter((video) => !video.high_impact);
      tally.push({
        slot: `${type} · ${intensity}`,
        total: inSlot.length,
        nonHighImpact: impactSafe.length,
        upTo20: impactSafe.filter((video) => video.duration_minutes <= 20).length,
        upTo30: impactSafe.filter((video) => video.duration_minutes <= 30).length,
        upTo45: impactSafe.filter((video) => video.duration_minutes <= 45).length,
      });
      report(
        `${type} · ${intensity} has at least ${minimumPerSlot} non-high-impact videos`,
        impactSafe.length >= minimumPerSlot,
        [`found ${impactSafe.length}`],
      );
    }
  }

  const trainerIds = new Set(trainers.map((trainer) => trainer.id));
  const unknownTrainer = videos.filter((video) => !trainerIds.has(video.trainer_id));
  report(
    "Every video belongs to a known trainer",
    unknownTrainer.length === 0,
    unknownTrainer.map((video) => `${video.id} → ${video.trainer_id}`),
  );

  const withoutVideos = trainers.filter((trainer) => !videos.some((video) => video.trainer_id === trainer.id));
  report(
    "Every trainer has at least one active video",
    withoutVideos.length === 0,
    withoutVideos.map((trainer) => trainer.id),
  );

  const notHttps = videos.filter((video) => !video.url.startsWith("https://"));
  report(
    "Every URL starts with https://",
    notHttps.length === 0,
    notHttps.map((video) => `${video.id} → ${video.url}`),
  );

  const repeatedUrls = duplicates(videos.map((video) => video.url));
  report("Every URL is unique", repeatedUrls.length === 0, repeatedUrls);

  console.log("\nPer-slot tally of active videos (information for S-02, not an assertion):");
  console.table(
    Object.fromEntries(
      tally.map(({ slot, ...counts }) => [
        slot,
        {
          total: counts.total,
          "non-high-impact": counts.nonHighImpact,
          "≤20 min": counts.upTo20,
          "≤30 min": counts.upTo30,
          "≤45 min": counts.upTo45,
        },
      ]),
    ),
  );

  if (failed > 0) {
    console.error(`\n${failed} catalogue assertion(s) failed.`);
    process.exit(1);
  }
  console.log("All catalogue assertions passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
