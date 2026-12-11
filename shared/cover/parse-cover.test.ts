import { test } from "node:test";
import assert from "node:assert/strict";
import { last4Of, latinDigits, maskLast4, parseCover } from "./parse-cover.ts";

const scheme = (text: string) => parseCover(text).scheme;

test("CH-13.T4 parse: 'I have the Ayushman card' in 7 languages, native and romanised", () => {
  for (const text of [
    "I have the Ayushman card",
    "Ayushman Bharat card hai mere paas",
    "मेरे पास आयुष्मान कार्ड है",
    "ನನ್ನ ಬಳಿ ಆಯುಷ್ಮಾನ್ ಕಾರ್ಡ್ ಇದೆ",
    "ayushman card ide",
    "என்னிடம் ஆயுஷ்மான் அட்டை இருக்கு",
    "ayushman card irukku",
    "నా దగ్గర ఆయుష్మాన్ కార్డు ఉంది",
    "aayushman card undi",
    "আমার আয়ুষ্মান কার্ড আছে",
    "amar ayushman card ache",
    "माझ्याकडे आयुष्मान कार्ड आहे",
    "PM-JAY golden card",
  ])
    assert.equal(scheme(text), "pmjay", text);
});

test("CH-13.T4 parse: the 70+ Vay Vandana card wins over 'Ayushman' in the same words", () => {
  for (const text of [
    "Ayushman Vay Vandana card",
    "the 70+ card",
    "seventy plus card",
    "senior citizen card hai",
    "vaya vandana card irukku",
    "आयुष्मान वय वंदना कार्ड",
    "वय वन्दना कार्ड आहे",
    "ಆಯುಷ್ಮಾನ್ ವಯ ವಂದನಾ ಕಾರ್ಡ್",
    "ஆயுஷ்மான் வய வந்தனா அட்டை",
    "70 வயது மூத்த குடிமக்கள் அட்டை",
    "ఆయుష్మాన్ వయ వందన కార్డు",
    "আয়ুষ্মান বয় বন্দনা কার্ড",
    "ज्येष्ठ नागरिक कार्ड",
  ])
    assert.equal(scheme(text), "vay_vandana", text);
});

test("CH-13.T4 parse: Arogya Karnataka", () => {
  for (const text of [
    "Arogya Karnataka card",
    "AB-ArK card",
    "ಆರೋಗ್ಯ ಕರ್ನಾಟಕ ಕಾರ್ಡ್ ಇದೆ",
    "आरोग्य कर्नाटक कार्ड",
    "ஆரோக்கிய கர்நாடகா அட்டை",
    "ఆరోగ్య కర్ణాటక కార్డు",
    "আরোগ্য কর্ণাটক কার্ড",
  ])
    assert.equal(scheme(text), "abark", text);
});

test("CH-13.T4 parse: 'no card' wins, unless the 'no' is about the number", () => {
  for (const text of [
    "no card",
    "No",
    "I don't have any card",
    "I don't have the Ayushman card",
    "card nahi hai",
    "मेरे पास कोई कार्ड नहीं है",
    "ಕಾರ್ಡ್ ಇಲ್ಲ",
    "card illa",
    "அட்டை இல்லை",
    "card illai",
    "కార్డు లేదు",
    "card ledu",
    "কার্ড নেই",
    "card nei",
    "कार्ड नाही",
  ])
    assert.equal(scheme(text), "none", text);
  assert.deepEqual(parseCover("no card"), { scheme: "none", last4: null });
  assert.equal(scheme("Ayushman card hai, number yaad nahi"), "pmjay");
  assert.equal(scheme("ஆயுஷ்மான் அட்டை இருக்கு, எண் நினைவில்லை"), "pmjay");
  assert.equal(scheme("ಕಾರ್ಡ್ ಇಲ್ಲಿದೆ, ಆಯುಷ್ಮಾನ್"), "pmjay", "ಇಲ್ಲಿ is 'here', not 'no'");
  assert.deepEqual(parseCover("Ayushman card no. 4821"), { scheme: "pmjay", last4: "4821" });
  assert.deepEqual(parseCover("card no 4821"), { scheme: null, last4: "4821" });
});

test("CH-13.T4 parse: 'not sure' is no answer yet, and nothing known is null", () => {
  assert.equal(scheme("I'm not sure"), null);
  assert.equal(scheme("पता नहीं"), null);
  assert.equal(scheme("தெரியல"), null);
  assert.equal(scheme("I don't know the number but I have the Ayushman card"), "pmjay");
  assert.deepEqual(parseCover(""), { scheme: null, last4: null });
  assert.deepEqual(parseCover("my knee hurts"), { scheme: null, last4: null });
});

test("CH-13.T4 parse: only the last 4 of a spoken number, in any script", () => {
  assert.deepEqual(parseCover("Ayushman card ending 4821"), { scheme: "pmjay", last4: "4821" });
  assert.equal(last4Of("1234 5678 9012"), "9012");
  assert.equal(last4Of("1234-5678-9012-3456"), "3456");
  assert.equal(last4Of("70 plus card"), null, "a short number is not a card number");
  assert.equal(last4Of("70+ card, ending 4821"), "4821");
  assert.equal(last4Of("வய வந்தனா அட்டை ௪௮௨௧"), "4821");
  assert.equal(last4Of("कार्ड ४८२१"), "4821");
  assert.equal(last4Of("কার্ড ৪৮২১"), "4821");
  assert.equal(last4Of("ಕಾರ್ಡ್ ೪೮೨೧"), "4821");
  assert.equal(last4Of("కార్డు ౪౮౨౧"), "4821");
  assert.equal(latinDigits("௧௨ ४५"), "12 45");
  assert.equal(maskLast4("PMJAY-1234-5678-AB9Z"), "AB9Z");
  assert.equal(maskLast4(" 9876 5432 1098 "), "1098");
  assert.equal(maskLast4("12"), null);
  assert.equal(maskLast4(null), null);
});
