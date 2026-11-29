"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

// --- Baked land mask (equirectangular, 1 bit / cell, base64 bit-packed) ---
const GRID_W = 512;
const GRID_H = 256;
const LAND_DATA_B64 = [
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AP//DwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/P///wAA4P////8DAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/////w/+77/////HAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHP/////h////////f/8/AAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAgP8B/P8f////////////AQAAAAAAMAcAAAD4AAAAAAAAAPgPAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAID/7///B/j/////////PwAAAAAAx/E/AAAAAAAAAAAAAADwPwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABwA",
  "/I//D4D//////////x8AAAAAAP8/AAAAAAAAAAAAAAAAgD8HAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD88/D7/w//////////",
  "//8PAAAAAAD8BwEAAAAAAAAAAAAAAADAPwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAHAIADuP8B+P//////////DwAAAAAA4MED",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPAHAADAA/7/Afj//////////z8AAAAAAMAAAAAAAAAAAAAAAAAA",
  "AAD/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB8ODjAH3gAMADg//////////8HAAAAAAAAAAAAAAAAAAD/AQAAAADw//8BAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAP7jQx7wwx8AAADw////////DwAAAAAAAAAAAAAAAAD8AwAAAAD/////AwAAAPg/AAAAAAAAAAAAAAAA",
  "AAAAAACAHwCA5/8/AAAAwP///////wcAAAAAAAAAAAAAAACAPwAAAAD4////fwAAAADwHzwAAAAAAAAAAAAAAAAAAID/AQAAAAAA",
  "AAAAAID///////8BAAAAAAAAAAAAAAAAwAcAAAAA+P///w8AAAAAAAAAAAAAAAAAAAAAAAAAAACA/w8ABz8/HO8DAAAA////////",
  "AwAAAAAAAAAAAAAAAOABAAAA+P///////YEfAIAPAAAAAAAAAAAAAAAAAAAAwP/eycM+B/8fAAAAAPz//////wAAAAAAAAAAAAAA",
  "AAD4AAB8BPj/////////fwCAAwAAAAAAAAAAAAAAAAAAAOCf/78HfwP//x8AAAD+/////38AAAAAAAAAAAAAAAAAfAAAfOT7////",
  "/////38AwP8fAAAAAAAHAAAAAAAAAAAAD///B5gP////AwAA8P//////AQAAAAAAAAAAAAAAAPwAAD/3////////////+Pf/fwAA",
  "AACAAAAA8H8AAAAAAAD//x+AH/7//x8AALj/////zwEAAAAAAAAA/AcAAAAAAYB//P//////////////////BwAAAAAAAP7//x8A",
  "4E4A/v//kB+Af///AAD8/////38AAAAAAAAA8P8HAAAAAAAAf/7//////////////////wcAHAAAAID/////h///f/j/P/h8wA/4",
  "/wEAgP////8PAAAAAAAAAP7//wEAAADAD37+//////////////////////h/AwD4//////////8fwAMA/McPwH8AAMD/////AQAA",
  "AAAAAID///8/AAAY3H/8/P///////////////////////x8A4P//////////H4h/cP/jDxz/DwDw////AwAAAAAAAADg/////4HD",
  "//////j///////////////////////9/AID//////////////////w8M/x8A+P///wAAAAAAAAAA8P////+D8f///3/+////////",
  "/////////////////x9g/v///////////////78DgP//APD//z8AAAAGAAAAAPj////4kf////+/////////////////////////",
  "//w//v////////////////8fAMB/eADw//8DAMD/BwAAAAD+//j/A/7////////////////////////////////AB/j/////////",
  "////////7wH+/wEAwP9/AAAA/w8AAAAA/z/w/wP+////////////////////////////////AAIA+P///////////////+cPjv8H",
  "AMD/PwAAAP4HAAAAgP8//v/j////////////////////////////////HwAgAPj//////////////3/wOQC8DwCA/z8AAAAwAAAA",
  "AOD/D////////////////////////////////////z8AAMD///////////////8/AAAA+AwAAP8PAAAAAAAAAAD8/8P/////////",
  "//////////////////////////9/AADg////////////////DwBC3oADAAD+BwAAAAAAAAAA///B////////////////////////",
  "//////////z/BwAA8P///////////////wcAAP4DAAAA/AcAAAAAAAAAgP//gP///////////////////////////////3j+fwAA",
  "AOD//77///////////8DAAD+HwAAAMAHAAAAAAAAAID//8H//////////////////////////////z8Y/w8AAADM/38f+P//////",
  "////AQAA/B8AAAAAAwAAAAAAAACA//8HB/7///////////////////////////8PwD8EAAAAAPwfAwD+/////////wEAAP4fGAAA",
  "AAAAAAAAAAAAAP//A/j///////////////////////////+PD/AAAAAAAAC0PwAA+P////////8HAAD+fzwAAAAAAAAAAAAAAAAf",
  "/wD+//////////////////////////8BAAB4AAAAAAAAAA8AAAD+////////DwAA/P9/AAAAAAAAAAAAAAcAAP8A+P//////////",
  "////////////////AAAAPgAAAAAAAIBzAAAA/P///////x8AAPj//wAAAAAAAAAAAAAfAEB+gP3/////////////////////////",
  "PwAAgP8AAAAAAADgAAAAAPj/////////AwD4//8AAAAAAAAAAAAADwBwfMD//////////////////////////w8AAMD/AAAAAAAA",
  "PAAAAADw/////////w8A/P//AwAAAAAAAAAAAB8AMB/A//////////////////////////8HAADgPwAAAAAAAAMAAAAAwP//////",
  "////A/7//wcAAAAAAAAAAAA+ADADwP//////////////////////////AQAA4D8AAAAAAAAAAAAAAMD//////////4f///9/AAAA",
  "AAAAAADweABwgPf//////////////////////////wcAAOAfAAAAAAAAAAAAAAAI//////////8H////fwAAAAAAAAAAfPAA8P//",
  "///////////////////////////vAADADwAAAAAAAAAAAAAACP//////////B/////8BAAAAAAAAAHj+gf//////////////////",
  "/////////////w8AwAcAAAAAAAAAAAAAABD8/////////w//////AQAAAAAAAAA8/MP///////////////////////////////8P",
  "AMABAAAAAAAAAAAAAAAA/P////////8f/////wAAAAAAAAAAAP7j////////////////////////////////DADAAAAAAAAAAAAA",
  "AAAAAPj//////////////48BAAAAAAAAAAD++f///////////////////////////////wwAAAAAAAAAAAAAAAAAAADc////////",
  "/////+PHAAAAAAAAAAAABfz///////////////////////////////8cAAAAAAAAAAAAAAAAAAAAMP////////////9g4AEAAAAA",
  "AAAAACD/////////////////////////////////HAAAAAAAAAAAAAAAAAAAAOD+//////////8/D/APAAAAAAAAAADI////////",
  "////////////////////////fwQAAAAAAAAAAAAAAAAAAACA/P//////////3w/wHwAAAAAAAAAA/P//////////////////////",
  "/////////38EAAAAAAAAAAAAAAAAAAAAgP3//////////+8PABoAAAAAAAAAAPD///////////////////////////////8/BAAA",
  "AAAAAAAAAAAAAAAAAAD/////////////HwAYAAAAAAAAAADg////////z///+P//////////////////HwwAAAAAAAAAAAAAAAAA",
  "AAAA/////////////18GAAAAAAAAAAAAwP//////h8P/H/D//////////////////w8AAAAAAAAAAAAAAAAAAAAAAP//////////",
  "////AQAAAAAAAAAAAMD///v//8Pv/wf8//////////////////8HAAAAAAAAAAAAAAAAAAAAAAD/////////////PAAAAAAAAAAA",
  "AADA///h//+B4f8D/v//////////////////AwYAAAAAAAAAAAAAAAAAAACA////////////PwwAAAAAAAAAAAAAwP/Hw///AQD/",
  "B////////////////////wF+AAAAAAAAAAAAAAAAAAAAgP///////////w8AAAAAAAAAAAAA+P8fgw///wAA/g/+////////////",
  "/////3+AfwAAAAAAAAAAAAAAAAAAAID///////////8HAAAAAAAAAAAAAPj/DxAP/H8AAPgP+P/////////////////DgA0AAAAA",
  "AAAAAAAAAAAAAACA////////////HwAAAAAAAAAAAAD4/w8QfvD/gAf4H+D/////////////////AYABAAAAAAAAAAAAAAAAAAAA",
  "gP///////////wAAAAAAAAAAAAAA8P8DAPjw//U//D/A/////////////////wCAAQAAAAAAAAAAAAAAAAAAAID//////////38A",
  "AAAAAAAAAAAAAPj/ATDg86L///9/+P//////////////x38AgAMAAAAAAAAAAAAAAAAAAAAA//////////9/AAAAAAAAAAAAAAD4",
  "/wAwwPDA////P/D//////////////2MeAIADAAAAAAAAAAAAAAAAAAAAAP//////////PwAAAAAAAAAAAAAA/P8AEIDgwf///z/w",
  "//////////////8QPACAAwAAAAAAAAAAAAAAAAAAAAD+/////////xcAAAAAAAAAAAAAAPh/AABAwMP///8/4P//////////////",
  "AHwAwAEAAAAAAAAAAAAAAAAAAAAA/P////////8PAAAAAAAAAAAAAADwfwAAPMCB////P+D//////////////xnwAOAAAAAAAAAA",
  "AAAAAAAAAAAAAPz/////////DwAAAAAAAAAAAAAAmB8AvyCAgf/////w//////////////8/8AD0AAAAAAAAAAAAAAAAAAAAAAD4",
  "/////////w8AAAAAAAAAAAAAAIAB/n8AAADE+P//////////////////D/AA/AAAAAAAAAAAAAAAAAAAAAAA8P////////8PAAAA",
  "AAAAAAAAAACAwf//AAAAAPn//////////////////wPw4P8AAAAAAAAAAAAAAAAAAAAAAPD/////////BwAAAAAAAAAAAAAAgP//",
  "fwAAAMD4//////////////////8DMPA/AAAAAAAAAAAAAAAAAAAAAACA/////////wEAAAAAAAAAAAAAAMD//38AAAAA+P//////",
  "////////////BwDcAwAAAAAAAAAAAAAAAAAAAAAAAP7//////38AAAAAAAAAAAAAAADw////AAAAAPz//////////////////w8A",
  "NwAAAAAAAAAAAAAAAAAAAAAAAAD+//////8/AAAAAAAAAAAAAAAA+P///w/AAAD8//////////////////8PAAYAAAAAAAAAAAAA",
  "AAAAAAAAAAAA/P//////HwAAAAAAAAAAAAAAAPj///8/8AMA/v//////////////////HwAGAAAAAAAAAAAAAAAAAAAAAAAAAJz/",
  "/////w8AAAAAAAAAAAAAAAD8////f/B/HP7//////////////////x8AAgAAAAAAAAAAAAAAAAAAAAAAAACY//////8PAAAAAAAA",
  "AAAAAAAA/P/////z//////////////////////8fAAAAAAAAAAAAAAAAAAAAAAAAAAAAGP/////BDgAAAAAAAAAAAAAAAPz/////",
  "//////+P////////////////PwAAAAAAAAAAAAAAAAAAAAAAAAAAACD///+BABwAAAAAAAAAAAAAAAD+////////v/3/D///////",
  "/////////x8AAAAAAAAAAAAAAAAAAAAAAAAAAABA/v9/AAAcAAAAAAAAAAAAAAAA/////////////x/+//////////////8fAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAA8Pj/PwAAPAAAAAAAAAAAAAAAwP////////9//P8f/P//////////////DwAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAOD5/z8AADgAAAAAAAAAAAAAAOD///////////j/P/D+/////////////wcAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4f8/",
  "AAA4AAAAAAAAAAAAAADw///////////w/38A/v////////////8HAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOP/PwAAMAAAAAAAAAAA",
  "AAAA+P//////////8f9/gfj/////////////AwAAAAAAAAAAAAAAAAAAAAAAAAAAAADD/x8AAAAAAAAAAAAAAAAAAPj/////////",
  "/+P//8EAgP///////////xEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAhP8fAAAAAgAAAAAAAAAAAAD8///////////j///jAQD/////",
  "//////8YAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAj/HwAAAAAAAAAAAAAAAAAA/v//////////g////w8A/v////////9/GAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAI/h8AAD4AAAAAAAAAAAAAAP7//////////4f///8PAPj/////////HwgAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAPwfAADxAQAAAAAAAAAAAAD///////////8P////HwD8////+f///wEAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAD8HwAM",
  "AAcAAAAAAAAAAAAA////////////H////w8A+P//D/j//zEAAAAAAAAAAAAAAAAAAAAAAgAAAAAAAAAA/D+ADwAOAAAAAAAAAAAA",
  "AP///////////x////8HAID//w/4//8QAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAPx/gA8APAAAAAAAAAAAAAD+//////////8f",
  "/v//AwAA//8H8P9/MAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAD4f4APAAAfAAAAAAAAAAAA/v//////////H/z//wMAAP//AeD/",
  "PxwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8P/hBwBAfgAAAAAAAAAAAP7//////////x/4//8BAAD//wDA/38YAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAID//wcADgQAAAAAAAAAAAD+//////////9/+P//AAAA/38AwP9/AAA4AAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAA//8DAAAAAAAAAAAAAAAA/v//////////f/D/fwAAAP8fAMD//wAAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPj/AwAA",
  "AAAAAAAAAAAAAP/////////////g/wcAAAD/HwDA/f8BADgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA+OMAAAAAAAAAAAAAAAD/",
  "////////////4P8DAAAA/gMAgPj/AwAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPD/AwAAAAAAAAAAAAAA/////////////+H/",
  "AAAAAP4DAAD4/wcAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg/wMAAAAAAAAAAAAAAP/////////////nPwAAAAD8AwAA+P8H",
  "ABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8BAAAAAAAAAAAAAAD/////////////zw8AAAAA/AMAAPj/BwDQAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAD4AQAAAAAAAAAAAAAA/////////////98AAAAAAPwDAAAw/wcAkAEAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAA8AEABAAAAAAAAAAAAP////////////8/AAAAAAD4AwAAMPwHABACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOABABcA",
  "AAAAAAAAAAD+////////////H4ABAAAA+AMAADD8BwAgBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAeB/AAAAAAAAAAAA+P//",
  "/////////z/4AQAAAPADAAAw+AMA4AIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAPg+3cBAAAAAAAAAPj//////////////wAA",
  "AADwAQAAEOAAAIICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACH8Pv/AQAAAAAAAADg//////////////8AAAAA4AQAABBgAABB",
  "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAfvv//wMAAAAAAAAA4P//////////////AAAAAGAEAAAwIAAAAA4AAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAADD+//8PAAAAAAAAAOD/////////////fwAAAABADgAAYAAAAMAPAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAg/v//HwAAAAAAAADA/////////////38AAAAAAA4AAGAAAABADgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPz//z8A",
  "AAAAAAAAAP////////////8/AAAAAAAMAADAAQBAAAsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8//9/AgAAAAAAAAD+/4P/",
  "///////PwAAAAAAAAAAgAMAYAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/P///x8AAAAAAAAA/H+A/////////x8AAAAA",
  "AAAAAIMHAPABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPz///8/AAAAAAAAADAAAPf///////8PAAAAAAAAAACPBwD8AQAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8////fwAAAAAAAAAAAADg////////BwAAAAAAAAAAngcAfAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAA/P////8AAAAAAAAAAAAAwP///////wcAAAAAAAAAADwHAH4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAP//////AAAAAAAAAAAAAMD///////8DAAAAAAAAAAB4DsD/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//////wEA",
  "AAAAAAAAAADg////////AAAAAAAAAAAA8A3Q/wAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACA//////8BAAAAAAAAAAAA4P//",
  "////fwAAAAAAAAAAAOAD+P8RYgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwP//////AAAAAAAAAAAAAOD//////x8AAAAAAAAA",
  "AADgB/h/iGEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMD//////wcAAAAAAAAAAADg//////8fAAAAAAAAAAAAwAf4fwQAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg//////8/AAAAAAAAAAAA4P//////DwAAAAAAAAAAAIAP8H9kAHwAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAA4P///////wAAAAAAAAAAAOD//////wcAAAAAAAAAAACAH+A/HABwGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AOD///////8FAAAAAAAAAADA//////8DAAAAAAAAAAAAAD/gPx4AQHwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/////////wAA",
  "AAAAAAAAgP//////AQAAAAAAAAAAAAB+gB820PP+BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4P////////8DAAAAAAAAAAD/////",
  "/wEAAAAAAAAAAAAAfAAINACg/z8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPD/////////BwAAAAAAAAAA//////8AAAAAAAAAAAAA",
  "AHgAAGQAAP5/AAMAAAAAAAAAAAAAAAAAAAAAAAAAAADg/////////z8AAAAAAAAAAP7///9/AAAAAAAAAAAAAABwAABEAADw/6AA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAA4P////////8/AAAAAAAAAAD+////fwAAAAAAAAAAAAAAgAEAAACA4P9zEAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAMD/////////PwAAAAAAAAAA/P////8AAAAAAAAAAAAAAMBjAAAAAOD/AyAAAAAAAAAAAAAAAAAAAAAAAAAAAACA",
  "/////////38AAAAAAAAAAPz/////AAAAAAAAAAAAAAAA/wEAAADg/wEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgP////////8/AAAA",
  "AAAAAAD4/////wAAAAAAAAAAAAAAAOAPAAAA8A8HAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAD/////////PwAAAAAAAAAA+P////8A",
  "AAAAAAAAAAAAAAAAwDkMAAAPBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/////////x8AAAAAAAAAAPj/////AAAAAAAAAAAAAAAA",
  "AAAEAwAAAA4AKAAAAAAAAAAAAAAAAAAAAAAAAAAAAP7///////8fAAAAAAAAAAD4/////wEAAAAAAAAAAAAAAAAACAEAAAA4AAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAD+////////DwAAAAAAAAAA+P////8DAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAA/P///////wcAAAAAAAAAAPj/////AwAAAAAAAAAAAAAAAAAAACAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPz/",
  "//////8DAAAAAAAAAAD4/////wMAAAAAAAAAAAAAAAAAAAD8BwwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4////////AQAAAAAA",
  "AAAA/P////8DYAAAAAAAAAAAAAAAAAAA/gMOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+P///////wEAAAAAAAAAAPz/////A2AA",
  "AAAAAAAAAAAAAAAAAP4DDgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPD///////8BAAAAAAAAAAD+/////wNwAAAAAAAAAAAAAAAA",
  "ADj/AT4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg////////AQAAAAAAAAAA/v////8D+AAAAAAAAAAAAAAAAAD8/wF+AAAAIAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAwP///////wEAAAAAAAAAAP7/////Af4AAAAAAAAAAAAAAAAA/v8HfgAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAD///////8AAAAAAAAAAAD+/////4B/AAAAAAAAAAAAAAAAAP//D34AAABAAMAAAAAAAAAAAAAAAAAAAAAAAAAA/P//",
  "////AAAAAAAAAAAA/v///z+APwAAAAAAAAAAAAAAAMD//z//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPj//////wAAAAAAAAAA",
  "AP7///8fgD8AAAAAAAAAAAAAAADA/////wAAAAAAMAAAAAAAAAAAAAAAAAAAAAAAAADw//////8AAAAAAAAAAAD+////D4A/AAAA",
  "AAAAAAAAAAAA4P////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8P//////AAAAAAAAAAAA/P///wOAPwAAAAAAAAAAAAAAAPD/",
  "////AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPD/////fwAAAAAAAAAAAPz///8BgB8AAAAAAAAAAAAAAAD+/////wcAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAADw/////z8AAAAAAAAAAAD4////A4AfAAAAAAAAAAAAAADA//////8PAAAEAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAA8P////8/AAAAAAAAAAAA+P///wPAHwAAAAAAAAAAAAAA8P//////DwAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAPD/////",
  "HwAAAAAAAAAAAPD///8HwA8AAAAAAAAAAAAAAPj//////x8AADAAAAAAAAAAAAAAAAAAAAAAAAAAAADw/////w8AAAAAAAAAAADw",
  "////B8APAAAAAAAAAAAAAAD8//////8/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8P////8AAAAAAAAAAAAA8P///wPADwAAAAAA",
  "AAAAAAAA/P//////fwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPD///8/AAAAAAAAAAAAAOD///8DwAcAAAAAAAAAAAAAAP7/////",
  "//8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADw////DwAAAAAAAAAAAADg////AIAHAAAAAAAAAAAAAAD8////////AQAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAA+P///wcAAAAAAAAAAAAA4P//PwAAAAAAAAAAAAAAAAAA/P///////wMAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAPj///8HAAAAAAAAAAAAAOD//38AAAAAAAAAAAAAAAAAAP7///////8DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4////BwAA",
  "AAAAAAAAAADA//9/AAAAAAAAAAAAAAAAAAD8////////AwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+P///wcAAAAAAAAAAAAAwP//",
  "PwAAAAAAAAAAAAAAAAAA/P///////wMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPj///8HAAAAAAAAAAAAAID//z8AAAAAAAAAAAAA",
  "AAAAAPj///////8DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8////AwAAAAAAAAAAAAAA//8fAAAAAAAAAAAAAAAAAAD4////////",
  "AwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/P///wEAAAAAAAAAAAAAAP//DwAAAAAAAAAAAAAAAAAA8P///////wMAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAPz///8AAAAAAAAAAAAAAAD+/wcAAAAAAAAAAAAAAAAAAPD///////8DAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAD8//9/AAAAAAAAAAAAAAAA/P8HAAAAAAAAAAAAAAAAAADw////////AwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/P//PwAAAAAA",
  "AAAAAAAAAPz/AQAAAAAAAAAAAAAAAAAA4P8/8P///wEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPz//x8AAAAAAAAAAAAAAAD8/wAA",
  "AAAAAAAAAAAAAAAAAOD/A4D///8BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8//8fAAAAAAAAAAAAAAAA/D8AAAAAAAAAAAAAAAAA",
  "AADw/wAA9///AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/P//DwAAAAAAAAAAAAAAAHwAAAAAAAAAAAAAAAAAAAAA8AMAAPP/fwAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAP7/PwIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAADo/38AAABAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAD+/38AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4P8/AAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "//9/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAID/PwAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAP//fwAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACA/x8AAAAAAwAAAAAAAAAAAAAAAAAAAAAAAID//z8AAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAgP8fAAAAAAMAAAAAAAAAAAAAAAAAAAAAAACA//8fAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAADcAQAAAAA/AAAAAAAAAAAAAAAAAAAAAAAAAP9/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "HwAAAAAAAAAAAAAAAAAAAAAAAID//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAA",
  "AAAAAAAAAACA/38AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAgP8n",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAcAAACgAgAAAAAAAAAAAAAAAAAAAAAAAID/DwAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAHAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAA/j8AAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAACAAwAAAHgAAAAAAAAAAAAAAAAAAAAAAAAAQP8PAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAgAEAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAD/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHwAA",
  "AAAAAAAAAAAAAAAAAAAAAADA/wcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwA8AAAAAAAAAAAAAAAAA",
  "AAAAAAAAwP8BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAHAAAAAAAAAAAAAAAAAAAAAAAAAOD/AAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADgAwAAAAAAAAAAAAAAAAAAAAAAAADg/wEAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwP8HAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOD/AwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADw/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAA4P8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAOA/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADgPwAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4D8APgAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAfAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAdwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgP0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAD+AwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAA8AYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "YAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+AAAAAAAAAAAAAAAAAAAAAAAAAAD+",
  "AQAAAAAgAAA/wA8AAPwDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAADg/wcAAAAA/kTQ////",
  "8P////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAA/v9/fAAA+P//////////////AAAAAAAA",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAPAAAAAAAAAAAAAAAAAAAAAAAB8P////8HAP///////////////x8AAAAAAAAAAAAAAAAAAAAA",
  "AAAAAAAAAACcPwAAAAAAAAAAAAAAAAAAAACAH/7/////B4D/////////////////PwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAvH8A",
  "AAAAAAAAAAAAAAAAAA8A+P///////wH+//////////////////8HAAAAAAAAAAAAAAAAAAAAAAAAAAAAALz/AAAAAAAAAAAAAACA",
  "f/7///////////8B////////////////////fwAAAAAAAAAAAAAAAAAAAAAAAAAAAMB//wEAAAAAAAAAAMZ4/v//////////////",
  "wf//////////////////////AwAAAAAAAAAAAAAAAAAAgH8AAADgP/4BAAAAAAAAAID//////////////////+H/////////////",
  "/////////wcAAAAAAAAAAAAAAAAAACACAAIAAID/AQAAAAAAAADg//////////////////////////////////////////8DAAAA",
  "AAAAAAAAABgEAADgH/5/YAP//wMAAAAAAAAA/v//////////////////////////////////////////AQAAAAAAAAAAAAAAgHsA",
  "AP////////8BAAAAAAAAAPz/////////////////////////////////////////PwAAAAAAAAAAAPj/////HwD8//////8fAAAA",
  "AAAAAAD//////////////////////////////////////////wcAAAAAAAAAAP//////////////////BwAAAAAAAADw////////",
  "//////////////////8BAAAAAAAAAAD/////////////////HwAAAAAAAADw////////////////////////////////////////",
  "////AQAAAAAAAADw////////////////AwAAAAAAAADA/////////////////////////////////////////////wEAAAAAAID/",
  "/////////////////38AAAAAAAAA/P////////////////////////////////////////////8DAAAAAAAH////////////////",
  "//8BAAAAAPwB4P//////////////////////////////////////////////HwAAAAAAHvD/////////////////AQAAAAD+A+D/",
  "/////////////////////////////////////////////wEAAAAAAAAAwP///////////////wcAAAKA/wMAwP//////////////",
  "//////////////////////////////8PAAAAAAAAAPz5/////////////////z8AAAAAAPj/////////////////////////////",
  "////////////////HwAAAAAAAADg////////////////////fwAA//n/////////////////////////////////////////////",
  "/38AAAAAAAAAgP////////////////////8P/v//////////////////////////////////////////////////AwAAAAAAAMD/",
  "//////////////////////////////////////////////////////////////////////////8AAAB4AAAA/P//////////////",
  "////////////////////////////////////////////////////////////HwD//x8AAADg////////////////////////////",
  "//////////////////////////////////////////////////////+H////////////////////////////////////////////",
  "////////////////////////////////////////////////////////////////////////////////////////////////////",
  "////////////////////////////////////////////////////////////////////////////////////////////////////",
  "////////////////////////////////////////////////////////////////////////////////////////////////////",
  "////////////////////////////////////////////////////////////////////////////////////////////////////",
  "////////////////////////////////////////////////////////////////////////////////////////////////////",
  "/////////////////////////////////////////////w=="
].join("");

let _landCache = null;
const getLandBits = () => {
  if (_landCache) return _landCache;
  try {
    const bin = atob(LAND_DATA_B64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    _landCache = arr;
  } catch (e) {
    _landCache = new Uint8Array(Math.ceil((GRID_W * GRID_H) / 8));
  }
  return _landCache;
};

const sampleLandMask = (u, v) => {
  const bits = getLandBits();
  let px = Math.floor(u * GRID_W);
  let py = Math.floor(v * GRID_H);
  if (px < 0) px = 0;
  else if (px >= GRID_W) px = GRID_W - 1;
  if (py < 0) py = 0;
  else if (py >= GRID_H) py = GRID_H - 1;
  const idx = py * GRID_W + px;
  return (bits[idx >> 3] & (1 << (idx & 7))) !== 0;
};

const readColor = (colorStr) => {
  let c = new THREE.Color();
  let a = 1;
  if (!colorStr || typeof colorStr !== "string") return { color: c, alpha: a };
  let s = colorStr.trim();
  if (s.startsWith("var(")) {
    const comma = s.indexOf(",");
    const close = s.lastIndexOf(")");
    if (comma !== -1 && close > comma) {
      s = s.slice(comma + 1, close).trim();
    }
  }
  try {
    if (s.startsWith("rgba") || s.startsWith("hsla")) {
      const parts = s.match(/[\d.]+/g);
      if (parts && parts.length >= 4) {
        a = parseFloat(parts[3]);
      }
      c.setStyle(s);
    } else if (s[0] === "#" && s.length === 9) {
      a = parseInt(s.slice(7, 9), 16) / 255;
      c.set(s.slice(0, 7));
    } else {
      const hex = s.match(/#[0-9a-fA-F]{3,8}\b/);
      c.set(hex ? hex[0].slice(0, 7) : s);
    }
  } catch (e) {}
  return { color: c, alpha: a };
};

const fluidEase = "cubic-bezier(0.16, 1, 0.3, 1)";

const TRADING_MARKERS = [
  {
    label: "MUMBAI (NSE / MCX)",
    lat: 19.076,
    lng: 72.877,
    description: "Indian Financial Hub — Live F&O, Equity & Commodities trading.",
    buttonText: "Trade NSE & MCX",
    buttonLink: "/signup",
  },
  {
    label: "NEW YORK (US STOCKS)",
    lat: 40.7128,
    lng: -74.006,
    description: "Wall Street — Nasdaq, NYSE & US Index Trading with leverage.",
    buttonText: "Trade US Stocks",
    buttonLink: "/signup",
  },
  {
    label: "LONDON (FOREX)",
    lat: 51.5074,
    lng: -0.1278,
    description: "London Market — Global Major Forex Pairs & Metals.",
    buttonText: "Trade Forex",
    buttonLink: "/signup",
  },
  {
    label: "DUBAI (CRYPTO)",
    lat: 25.2048,
    lng: 55.2708,
    description: "Crypto Market 24/7 — Bitcoin, Ethereum & Futures.",
    buttonText: "Trade Crypto",
    buttonLink: "/signup",
  },
  {
    label: "TOKYO (INDICES)",
    lat: 35.6762,
    lng: 139.6503,
    description: "Nikkei 225 & Asian Market Futures.",
    buttonText: "Trade Indices",
    buttonLink: "/signup",
  },
];

export default function IsoGlobe({ className = "" }) {
  const mountRef = useRef(null);
  const [openHotspot, setOpenHotspot] = useState(-1);
  const openHotspotRef = useRef(-1);
  useEffect(() => {
    openHotspotRef.current = openHotspot;
  }, [openHotspot]);

  const markerElsRef = useRef([]);
  const markersDataRef = useRef([]);

  useEffect(() => {
    const markerRadius = 1.02;
    markersDataRef.current = TRADING_MARKERS.map((marker) => {
      const latRad = marker.lat * (Math.PI / 180);
      const lngRad = marker.lng * (Math.PI / 180);
      const y = Math.sin(latRad);
      const radiusAtY = Math.cos(latRad);
      const x = Math.sin(lngRad) * radiusAtY;
      const z = Math.cos(lngRad) * radiusAtY;
      const localPos = new THREE.Vector3(x * markerRadius, y * markerRadius, z * markerRadius);
      return { x: -9999, y: -9999, visible: false, localPos };
    });
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let width = container.clientWidth;
    let height = container.clientHeight;
    if (width < 2 || height < 2) {
      width = container.parentElement?.clientWidth || 500;
      height = container.parentElement?.clientHeight || 500;
    }
    if (width < 2 || height < 2) {
      width = 500;
      height = 500;
    }

    const tempWorldPos = new THREE.Vector3();
    const tempCenter = new THREE.Vector3();
    const tempCamDir = new THREE.Vector3();
    const tempNormal = new THREE.Vector3();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 3.5;

    const dpr = window.devicePixelRatio || 1;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(dpr, 2));
    container.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    const mainGroup = new THREE.Group();
    mainGroup.rotation.order = "XYZ";
    let appearProgress = 0;
    let introStartTime = null;
    const fitScale = Math.min(1, width / 2.4, height / 2.4) * 1.15;
    let currentScale = fitScale;
    mainGroup.position.set(0, 0, 0);
    mainGroup.scale.setScalar(currentScale);

    let targetRotationX = (16 * Math.PI) / 180;
    let targetRotationY = (-21 * Math.PI) / 180;
    mainGroup.rotation.set(0.4, -Math.PI / 1.5, 0);
    scene.add(mainGroup);

    // Arcs
    const arcGroup = new THREE.Group();
    arcGroup.renderOrder = 2;
    mainGroup.add(arcGroup);

    const arcMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAppear: { value: 1 },
        uColor: { value: readColor("#0d9488").color },
        uSpeed: { value: 0.25 },
        uPulseWidth: { value: 0.18 },
        uBaseOpacity: { value: 0.45 },
      },
      vertexShader: `
        attribute float aT;
        attribute float aPhase;
        varying float vT;
        varying float vPhase;
        varying float vFacing;
        void main() {
            vT = aT;
            vPhase = aPhase;
            vFacing = normalize(normalMatrix * normalize(position)).z;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uSpeed;
        uniform float uPulseWidth;
        uniform float uBaseOpacity;
        uniform float uAppear;
        varying float vT;
        varying float vPhase;
        varying float vFacing;
        void main() {
            float head = fract(uTime * uSpeed + vPhase);
            float d = head - vT;
            if (d < 0.0) d += 1.0;
            float comet = smoothstep(uPulseWidth, 0.0, d);
            float alpha = uBaseOpacity + comet * (1.0 - uBaseOpacity);
            float front = smoothstep(-0.1, 0.3, vFacing);
            gl_FragColor = vec4(uColor, alpha * uAppear * front);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    // Build arcs
    const toVec = (lat, lng) => {
      const latRad = (lat * Math.PI) / 180;
      const lngRad = (lng * Math.PI) / 180;
      const r = Math.cos(latRad);
      return new THREE.Vector3(Math.sin(lngRad) * r, Math.sin(latRad), Math.cos(lngRad) * r).normalize();
    };

    const pairs = [];
    for (let i = 0; i < TRADING_MARKERS.length; i++) {
      pairs.push([i, (i + 1) % TRADING_MARKERS.length]);
    }
    const SEG = 64;
    pairs.forEach(([a, b], idx) => {
      const v0 = toVec(TRADING_MARKERS[a].lat, TRADING_MARKERS[a].lng);
      const v1 = toVec(TRADING_MARKERS[b].lat, TRADING_MARKERS[b].lng);
      const omega = Math.acos(Math.max(-1, Math.min(1, v0.dot(v1))));
      const lift = 0.06 + (omega / Math.PI) * 0.4;
      const positions = new Float32Array((SEG + 1) * 3);
      const tvals = new Float32Array(SEG + 1);
      const phaseArr = new Float32Array(SEG + 1);
      const phase = pairs.length > 0 ? idx / pairs.length : 0;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        let px, py, pz;
        if (omega < 1e-4) {
          px = v0.x; py = v0.y; pz = v0.z;
        } else {
          const s0 = Math.sin((1 - t) * omega) / Math.sin(omega);
          const s1 = Math.sin(t * omega) / Math.sin(omega);
          px = v0.x * s0 + v1.x * s1;
          py = v0.y * s0 + v1.y * s1;
          pz = v0.z * s0 + v1.z * s1;
        }
        const len = Math.sqrt(px * px + py * py + pz * pz) || 1;
        const h = (1 + lift * Math.sin(Math.PI * t)) / len;
        positions[s * 3] = px * h;
        positions[s * 3 + 1] = py * h;
        positions[s * 3 + 2] = pz * h;
        tvals[s] = t;
        phaseArr[s] = phase;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("aT", new THREE.Float32BufferAttribute(tvals, 1));
      geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phaseArr, 1));
      const line = new THREE.Line(geo, arcMat);
      line.renderOrder = 2;
      arcGroup.add(line);
    });

    // Particle Cloud (Globe dots)
    const dotsUniforms = {
      color: { value: readColor("#0d9488").color },
      uHoverColor: { value: readColor("#14b8a6").color },
      opacity: { value: 0.95 },
      uHoverPos: { value: new THREE.Vector3(0, 0, 0) },
      uHoverActive: { value: 0 },
      uHoverRadius: { value: 0.45 },
      uTime: { value: 0 },
      uAppear: { value: 0 },
      uLensMag: { value: 0.02 },
      uLensBulge: { value: 0.02 },
      uLensScale: { value: 1 },
      uBackOpacity: { value: 0.15 },
      uPersistent: { value: 0 },
    };

    const positions = [];
    const sizes = [];
    const randoms = [];
    const starts = [];
    const SCATTER = 1.6;
    const phi = Math.PI * (3 - Math.sqrt(5));
    const actualNumPoints = 45000;

    for (let i = 0; i < actualNumPoints; i++) {
      let rawY = 1 - (i / (actualNumPoints - 1)) * 2;
      const radiusAtY = Math.sqrt(1 - rawY * rawY);
      const theta = phi * i;
      let x = Math.cos(theta) * radiusAtY;
      let y = rawY;
      let z = Math.sin(theta) * radiusAtY;
      x += (Math.random() - 0.5) * 0.05;
      y += (Math.random() - 0.5) * 0.05;
      z += (Math.random() - 0.5) * 0.05;
      const len = Math.sqrt(x * x + y * y + z * z);
      x /= len; y /= len; z /= len;
      let u = 0.5 + Math.atan2(x, z) / (2 * Math.PI);
      let v = 0.5 - Math.asin(y) / Math.PI;

      if (sampleLandMask(u, v)) {
        const randVal = Math.random();
        const finalSize = 4.5 * (1 + (randVal - 0.5) * 1 * 2);
        positions.push(x, y, z);
        sizes.push(Math.max(0.1, finalSize));
        randoms.push(randVal);
        starts.push((Math.random() * 2 - 1) * SCATTER, (Math.random() * 2 - 1) * SCATTER, (Math.random() * 2 - 1) * SCATTER);
      }
    }

    // Fallback: if land mask fails to decode, still render a visible globe
    if (positions.length === 0) {
      for (let i = 0; i < 12000; i++) {
        const rawY = 1 - (i / 11999) * 2;
        const radiusAtY = Math.sqrt(1 - rawY * rawY);
        const theta = phi * i;
        const x = Math.cos(theta) * radiusAtY;
        const y = rawY;
        const z = Math.sin(theta) * radiusAtY;
        const randVal = Math.random();
        positions.push(x, y, z);
        sizes.push(Math.max(0.1, 4.5 * (1 + (randVal - 0.5))));
        randoms.push(randVal);
        starts.push((Math.random() * 2 - 1) * SCATTER, (Math.random() * 2 - 1) * SCATTER, (Math.random() * 2 - 1) * SCATTER);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
    geo.setAttribute("aRandom", new THREE.Float32BufferAttribute(randoms, 1));
    geo.setAttribute("aStart", new THREE.Float32BufferAttribute(starts, 3));

    const mat = new THREE.ShaderMaterial({
      uniforms: dotsUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aRandom;
        attribute vec3 aStart;
        uniform vec3 uHoverPos;
        uniform float uHoverActive;
        uniform float uHoverRadius;
        uniform float uTime;
        uniform float uAppear;
        uniform float uLensMag;
        uniform float uLensBulge;
        uniform float uLensScale;
        uniform float uBackOpacity;
        uniform float uPersistent;

        varying float vAlpha;
        varying float vEffect;
        varying float vDepthFade;
        varying float vPointSize;
        varying float vAppear;

        void main() {
            vec3 home = position;
            vec3 pos;
            float assembled;
            float reveal = smoothstep(0.0, 0.12, uAppear);
            float delay = aRandom * 0.25;
            float cp = clamp((uAppear - 0.15 - delay) / 0.6, 0.0, 1.0);
            assembled = 1.0 - pow(1.0 - cp, 3.0);
            pos = mix(aStart, home, assembled);
            vAppear = reveal;

            vec3 normal = normalize(home);
            float dist = distance(pos, uHoverPos);
            float effect = 1.0 - smoothstep(0.0, uHoverRadius, dist);
            vEffect = effect * uHoverActive;

            if (vEffect > 0.0) {
                vec3 toCenter = pos - uHoverPos;
                float distToCenter = length(toCenter);
                if (distToCenter > 0.001) {
                    vec3 tangentPush = normalize(toCenter - dot(toCenter, normal) * normal);
                    float magnify = sin(effect * 3.14159) * uLensMag * uHoverActive;
                    pos += tangentPush * magnify;
                    float bulge = sin(effect * 1.570796) * uLensBulge * uHoverActive;
                    pos += normal * bulge;
                }
            }

            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            gl_Position = projectionMatrix * mvPosition;

            float facing = normalize(normalMatrix * normal).z;
            float front = smoothstep(-0.25, 0.25, facing);
            vDepthFade = mix(uBackOpacity, 1.0, front);
            float pulse = sin(uTime * 2.0 + aRandom * 10.0) * 0.15 + 0.85;
            float scale = 1.0 + (effect * uLensScale * uHoverActive);

            gl_PointSize = (aSize * scale * pulse) * (2.0 / -mvPosition.z);
            vPointSize = gl_PointSize;
            vAlpha = 0.4 + 0.6 * aRandom;
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform vec3 uHoverColor;
        uniform float opacity;
        varying float vAlpha;
        varying float vEffect;
        varying float vDepthFade;
        varying float vPointSize;
        varying float vAppear;

        void main() {
            float dist = length(gl_PointCoord - vec2(0.5));
            if (dist > 0.5) discard;
            float aa = 1.25 / max(vPointSize, 1.0);
            float strength = 1.0 - smoothstep(0.5 - aa, 0.5, dist);
            vec3 finalColor = mix(color, uHoverColor, vEffect);
            gl_FragColor = vec4(finalColor, strength * opacity * vAlpha * vAppear * vDepthFade);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const dotsMesh = new THREE.Points(geo, mat);
    dotsMesh.renderOrder = 1;
    mainGroup.add(dotsMesh);

    // Pointer Interaction & Drag
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };
    let dragVelocity = { x: 0, y: 0 };

    const onPointerDown = (e) => {
      if (e.target.closest(".marker-button")) return;
      if (openHotspotRef.current !== -1) setOpenHotspot(-1);
      isDragging = true;
      previousMousePosition = { x: e.clientX, y: e.clientY };
      dragVelocity = { x: 0, y: 0 };
    };

    const onPointerMove = (e) => {
      if (isDragging) {
        const deltaX = e.clientX - previousMousePosition.x;
        const deltaY = e.clientY - previousMousePosition.y;
        const DRAG_SENS = 0.008;
        dragVelocity.x = deltaX * DRAG_SENS;
        targetRotationY += dragVelocity.x;
        dragVelocity.y = deltaY * DRAG_SENS;
        targetRotationX += dragVelocity.y;
        targetRotationX = Math.max(-1.2, Math.min(1.2, targetRotationX));
        previousMousePosition.x = e.clientX;
        previousMousePosition.y = e.clientY;
      }
    };

    const onPointerUp = () => { isDragging = false; };

    container.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    let animationFrameId = null;
    let lastFrameTime = null;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const now = performance.now();
      const time = now * 0.001;
      const dt = lastFrameTime === null ? 1 / 60 : Math.min(0.1, (now - lastFrameTime) / 1000);
      lastFrameTime = now;
      const frames = dt * 60;
      const damp = (a) => 1 - Math.pow(1 - a, frames);

      if (appearProgress < 1) {
        if (introStartTime === null) introStartTime = now;
        appearProgress = Math.min(1, (now - introStartTime) / 2500);
        dotsUniforms.uAppear.value = appearProgress;
      }
      dotsUniforms.uTime.value = time;
      arcMat.uniforms.uTime.value = time;
      arcMat.uniforms.uAppear.value = appearProgress;

      const focusIdx = openHotspotRef.current;
      if (focusIdx !== -1 && TRADING_MARKERS[focusIdx]) {
        const marker = TRADING_MARKERS[focusIdx];
        targetRotationY = -(marker.lng * (Math.PI / 180));
        targetRotationX = marker.lat * (Math.PI / 180);
      }

      if (!isDragging && focusIdx === -1) {
        targetRotationY += 0.006 * frames;
      }

      if (!isDragging) {
        targetRotationY += dragVelocity.x * frames;
        dragVelocity.x *= Math.pow(0.95, frames);
      }

      mainGroup.rotation.y += (targetRotationY - mainGroup.rotation.y) * damp(0.08);
      mainGroup.rotation.x += (targetRotationX - mainGroup.rotation.x) * damp(0.08);

      renderer.render(scene, camera);

      // Project Marker 2D positions
      tempCenter.set(0, 0, 0).applyMatrix4(mainGroup.matrixWorld);
      TRADING_MARKERS.forEach((marker, idx) => {
        const el = markerElsRef.current[idx];
        const mData = markersDataRef.current[idx];
        if (!el || !mData) return;

        tempWorldPos.copy(mData.localPos).applyMatrix4(mainGroup.matrixWorld);
        tempNormal.copy(tempWorldPos).sub(tempCenter).normalize();
        tempCamDir.copy(camera.position).sub(tempWorldPos).normalize();
        const dot = tempNormal.dot(tempCamDir);
        let opacity = 1;
        if (dot < -0.1) opacity = 0;
        else if (dot < 0.2) opacity = (dot + 0.1) / 0.3;

        if (opacity > 0) {
          tempWorldPos.project(camera);
          const screenX = (tempWorldPos.x * 0.5 + 0.5) * width;
          const screenY = (-(tempWorldPos.y * 0.5) + 0.5) * height;
          el.style.transform = `translate3d(${screenX}px, ${screenY}px, 0)`;
          el.style.opacity = (Math.max(0, Math.min(1, opacity)) * appearProgress).toString();
          el.style.visibility = "visible";
        } else {
          el.style.opacity = "0";
          el.style.visibility = "hidden";
        }
      });
    };

    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      width = entries[0].contentRect.width;
      height = entries[0].contentRect.height;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      scene.clear();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className={`iso-globe-wrap relative h-full w-full ${className}`} style={{ minHeight: 380, minWidth: 280 }}>
      <style>{`
        @keyframes auroraBeaconPulse {
          0%   { transform: translate(-50%, -50%) scale(0.5); opacity: 0.8; }
          70%  { opacity: 0; }
          100% { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
        }
      `}</style>
      <div ref={mountRef} className="absolute inset-0 z-10" />

      {/* Hotspots & Cards layer */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {TRADING_MARKERS.map((marker, idx) => {
          const isOpen = openHotspot === idx;
          return (
            <div
              key={marker.label}
              ref={(el) => (markerElsRef.current[idx] = el)}
              className="pointer-events-none absolute top-0 left-0"
              style={{ opacity: 0, willChange: "transform, opacity" }}
            >
              <div
                className="pointer-events-auto flex cursor-pointer flex-col items-start"
                style={{ transform: "translate(-50%, -50%)" }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setOpenHotspot((prev) => (prev === idx ? -1 : idx));
                }}
              >
                <div
                  className="flex items-center gap-2 rounded-full border border-teal-500/20 bg-white/95 px-3 py-1.5 shadow-lg backdrop-blur-md transition-all duration-300 hover:scale-105"
                  style={{
                    boxShadow: isOpen
                      ? "0 12px 34px rgba(13, 148, 136, 0.25), inset 0 0 0 1px rgba(13, 148, 136, 0.4)"
                      : "0 4px 16px rgba(0, 0, 0, 0.08)",
                  }}
                >
                  <span className="relative size-3 shrink-0">
                    <span
                      className="absolute top-1/2 left-1/2 size-3 rounded-full bg-teal-500"
                      style={{
                        transform: "translate(-50%, -50%)",
                        animation: isOpen ? "none" : "auroraBeaconPulse 2s ease-out infinite",
                      }}
                    />
                    <span
                      className="absolute top-1/2 left-1/2 rounded-full bg-teal-600"
                      style={{
                        width: isOpen ? "10px" : "7px",
                        height: isOpen ? "10px" : "7px",
                        transform: "translate(-50%, -50%)",
                      }}
                    />
                  </span>
                  <span className="whitespace-nowrap text-xs font-bold text-slate-800">{marker.label}</span>
                </div>

                <div
                  className="overflow-hidden transition-all duration-500"
                  style={{
                    maxHeight: isOpen ? "220px" : "0px",
                    opacity: isOpen ? 1 : 0,
                    marginTop: isOpen ? "8px" : "0px",
                  }}
                >
                  <div className="flex w-56 flex-col gap-2 rounded-xl border border-slate-200/80 bg-white/95 p-3 shadow-2xl backdrop-blur-md">
                    <div className="text-xs leading-snug text-slate-600">{marker.description}</div>
                    {marker.buttonText && (
                      <a
                        href={marker.buttonLink}
                        className="marker-button block rounded-lg bg-teal-600 py-1.5 text-center text-xs font-semibold text-white transition hover:bg-teal-700"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {marker.buttonText}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
