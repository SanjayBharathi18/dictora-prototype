import { test } from "node:test";
import assert from "node:assert/strict";
import { pincodeFromSpeech, spokenDigits, typedPincode } from "./pincode.ts";

test("CH-14.R1.2: a pincode said as digits, however the recogniser writes them", () => {
  for (const said of [
    "560011",
    "5 6 0 0 1 1",
    "56 00 11",
    "560 011",
    "5,60,011",
    "560-011",
    "My pincode is 560011, 3rd block",
    "Jayanagar 560011.",
    "560011ல இருக்கேன்",
    "५६००११",
    "೫೬೦೦೧೧",
    "௫௬௦௦௧௧",
  ])
    assert.equal(pincodeFromSpeech(said), "560011", said);
});

test("CH-14.R1.2: a pincode said in words, in English and in her language", () => {
  for (const said of [
    "five six zero zero one one",
    "Five six double zero one one",
    "five six oh oh one one",
    "five sixty zero eleven",
    "five six zero, umm, zero one one",
    "ஐந்து ஆறு பூஜ்ஜியம் பூஜ்ஜியம் ஒன்று ஒன்று",
    "அஞ்சு ஆறு சைபர் சைபர் ஒண்ணு ஒண்ணு",
    "ஃபைவ் சிக்ஸ் ஜீரோ ஜீரோ ஒன் ஒன்",
    "पाँच छह शून्य शून्य एक एक",
    "पांच छह डबल ज़ीरो एक एक",
    "ಐದು ಆರು ಸೊನ್ನೆ ಸೊನ್ನೆ ಒಂದು ಒಂದು",
    "ఐదు ఆరు సున్నా సున్నా ఒకటి ఒకటి",
    "পাঁচ ছয় শূন্য শূন্য এক এক",
    "পাঁচ ছয় শূন্য শূন্য এক এক", // য় as one code point
    "पाच सहा शून्य शून्य एक एक",
    "5 six 0 zero 1 one",
  ])
    assert.equal(pincodeFromSpeech(said), "560011", said);
});

test("CH-14.R1.2: anything but exactly 6 digits is not a pincode", () => {
  for (const said of [
    "",
    "I don't know",
    "56001",
    "5600111",
    "060011",
    "five six zero zero one",
    "five six zero zero one one two",
    "constructor toString",
  ])
    assert.equal(pincodeFromSpeech(said), null, said);
});

test("typed pincode and read-back", () => {
  assert.equal(typedPincode(" 560 011 "), "560011");
  assert.equal(typedPincode("५६००११"), "560011");
  assert.equal(typedPincode("56001"), null);
  assert.equal(typedPincode("060011"), null);
  assert.equal(typedPincode("abcdef"), null);
  assert.equal(spokenDigits("560011"), "5 6 0 0 1 1");
});
