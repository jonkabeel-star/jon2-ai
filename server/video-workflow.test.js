"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createVideoProject,
  advanceVideoProject,
  createUploadApproval,
  isApprovalValid,
  assertUploadAllowed,
  REQUIRED_RIGHTS,
  createStoryboard,
  buildImagePromptPack
} = require("./video-workflow");

const input = {
  idea: "قصة تعليمية أصلية عن رحلة قطرة ماء عبر الطبيعة.",
  audience: "العائلة",
  language: "ar-EG",
  durationSeconds: 180,
  genre: "educational"
};
const rights = Object.fromEntries(REQUIRED_RIGHTS.map(key => [key, true]));
const artifact = {
  videoSha256: "a".repeat(64),
  title: "رحلة قطرة الماء",
  description: "قصة تعليمية أصلية للأطفال والعائلة.",
  visibility: "private"
};

test("creates a validated private video project draft", () => {
  const project = createVideoProject(input);
  assert.equal(project.stage, "idea");
  assert.equal(project.language, "ar-EG");
  assert.equal(project.approval, null);
});

test("rejects missing or too-short ideas", () => {
  assert.throws(() => createVideoProject({ ...input, idea: "قصيرة" }));
});

test("rejects unsupported duration and language", () => {
  assert.throws(() => createVideoProject({ ...input, durationSeconds: 999 }));
  assert.throws(() => createVideoProject({ ...input, language: "xx" }));
});

test("does not allow skipping production stages", () => {
  const project = createVideoProject(input);
  assert.throws(() => advanceVideoProject(project, "rendered"));
});

test("blocks rendering until every rights category is confirmed", () => {
  let project = createVideoProject(input);
  project = advanceVideoProject(project, "script_ready");
  project = advanceVideoProject(project, "storyboard_ready");
  project = advanceVideoProject(project, "assets_ready");
  project = advanceVideoProject(project, "voice_ready");
  assert.throws(() => advanceVideoProject(project, "rendered"), /الحقوق/);
});

test("approval requires complete rights and a valid video hash", () => {
  assert.throws(() => createUploadApproval(artifact, {}), /الحقوق/);
  assert.throws(() => createUploadApproval({ ...artifact, videoSha256: "bad" }, rights));
});

test("approval is bound to exact video bytes and YouTube metadata", () => {
  const approval = createUploadApproval(artifact, rights);
  assert.equal(isApprovalValid(approval, artifact), true);
  assert.equal(isApprovalValid(approval, { ...artifact, videoSha256: "b".repeat(64) }), false);
  assert.equal(isApprovalValid(approval, { ...artifact, title: "عنوان مختلف" }), false);
  assert.equal(isApprovalValid(approval, { ...artifact, visibility: "public" }), false);
});

test("upload is denied unless project stage and exact approval both match", () => {
  const approval = createUploadApproval(artifact, rights);
  assert.throws(() => assertUploadAllowed({ stage: "quality_checked", approval }, artifact), {
    code: "UPLOAD_APPROVAL_REQUIRED"
  });
  assert.equal(assertUploadAllowed({ stage: "approved", approval }, artifact), true);
});

test("builds a bounded storyboard with normalized scene and dialogue fields", () => {
  const project = createVideoProject(input);
  const storyboard = createStoryboard(project, [
    {
      durationSeconds: 90,
      narration: "تبدأ الرحلة من السحاب.",
      visualDescription: "قطرة ماء لامعة تتشكل داخل سحابة بيضاء فوق وادٍ أخضر.",
      shotType: "wide",
      cameraMovement: "pan",
      dialogue: [{ speaker: "الراوي", text: "كل رحلة تبدأ بقطرة." }]
    },
    {
      durationSeconds: 90,
      narration: "تهبط القطرة نحو النهر.",
      visualDescription: "القطرة تهبط برفق باتجاه نهر صافٍ وسط الطبيعة.",
      shotType: "closeup",
      cameraMovement: "tracking",
      dialogue: []
    }
  ]);
  assert.equal(storyboard.scenes.length, 2);
  assert.equal(storyboard.plannedDurationSeconds, 180);
  assert.equal(storyboard.scenes[0].dialogue[0].speaker, "الراوي");
});

test("rejects storyboard timing outside the project duration tolerance", () => {
  const project = createVideoProject(input);
  assert.throws(() => createStoryboard(project, [{
    durationSeconds: 20,
    visualDescription: "مشهد قصير لا يحقق زمن الفيديو المطلوب."
  }]), /إجمالي زمن المشاهد/);
});

test("rejects unsafe or malformed storyboard structures", () => {
  const project = createVideoProject(input);
  assert.throws(() => createStoryboard(project, [{
    durationSeconds: 90,
    visualDescription: "وصف واضح للمشهد.",
    shotType: "unknown"
  }]), /بيانات المشهد/);
  assert.throws(() => createStoryboard(project, []), /مشهد/);
});

test("prepares image prompts without claiming image generation occurred", () => {
  const project = createVideoProject(input);
  const storyboard = createStoryboard(project, [
    {
      durationSeconds: 90,
      visualDescription: "قطرة ماء تتحرك عبر غابة خضراء مضاءة بالشمس."
    },
    {
      durationSeconds: 90,
      visualDescription: "القطرة تواصل رحلتها باتجاه النهر وسط الطبيعة."
    }
  ]);
  const prompts = buildImagePromptPack(storyboard, "رسوم ثلاثية الأبعاد دافئة");
  assert.equal(prompts.length, 2);
  assert.match(prompts[0].prompt, /رسوم ثلاثية الأبعاد دافئة/);
  assert.equal(prompts[0].status, "prompt_ready_generation_not_run");
});
