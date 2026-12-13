import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
env.allowLocalModels = false;
env.useBrowserCache = true;
env.useWasmCache = true;
env.cacheKey = "jon2-gemma-270m-cache-v1";
let generator = null;
let loading = false;
self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === "load") {
    if (generator) { self.postMessage({type:"status",state:"ready",text:"النموذج جاهز بالفعل."}); return; }
    if (loading) return;
    loading = true;
    try {
      self.postMessage({type:"status",state:"loading",text:"جاري تنزيل النموذج وتجهيزه..."});
      const progress_callback = (p) => {
        const name = p.file || p.name || "";
        const status = p.status || "loading";
        const pct = Number.isFinite(p.progress) ? Math.round(p.progress) : null;
        self.postMessage({type:"progress",status,text:(status==="progress" ? "تنزيل "+name+" — "+(pct===null?"":pct+"%") : status==="done" ? "اكتمل: "+name : "تجهيز ملفات النموذج: "+name)});
      };
      try {
        generator = await pipeline("text-generation", "amrshawqy/amr-lite-270m", { device:"webgpu", dtype:"q4", progress_callback });
      } catch (gpuError) {
        self.postMessage({type:"status",state:"loading",text:"تعذر مسار GPU؛ أجرب تشغيلًا أبطأ عبر WASM..."});
        generator = await pipeline("text-generation", "amrshawqy/amr-lite-270m", { device:"wasm", dtype:"q4", progress_callback });
      }
      loading = false;
      self.postMessage({type:"status",state:"ready",text:"النموذج جاهز. الاستدلال يعمل محليًا على الجهاز."});
    } catch (error) {
      loading = false;
      self.postMessage({type:"error",text:"فشل تحميل النموذج: "+(error?.message||String(error))+". تأكد من الاتصال والمساحة المتاحة ثم أعد المحاولة."});
    }
    return;
  }
  if (data.type === "generate") {
    if (!generator) { self.postMessage({type:"error",text:"حمّل النموذج أولًا."}); return; }
    try {
      const memoryText = (data.memories||[]).length ? "\nمعلومات ذاكرة قد تساعدك (استخدمها فقط إن كانت مرتبطة):\n"+data.memories.map(x=>"- "+x).join("\n") : "";
      const system = "أنت مساعد عربي صغير اسمه Jon2. أجب بالعربية الفصحى أو المصرية حسب طلب المستخدم. كن واضحًا ومختصرًا. إذا لم تعرف فقل لا أعرف. لا تخترع مصادر أو حقائق. أنت نموذج صغير وقد تخطئ."+memoryText;
      const messages = [{role:"system",content:system},...(data.messages||[])];
      const output = await generator(messages,{max_new_tokens:180,do_sample:true,temperature:0.65,repetition_penalty:1.12});
      const generated = output?.[0]?.generated_text;
      let answer = "";
      if (typeof generated === "string") answer = generated;
      else if (Array.isArray(generated)) answer = generated.filter(x=>x.role==="assistant").slice(-1)[0]?.content || generated.slice(-1)[0]?.content || "";
      self.postMessage({type:"reply",text:String(answer).trim()});
    } catch (error) {
      self.postMessage({type:"error",text:"تعذر توليد الرد: "+(error?.message||String(error))});
    }
  }
};
