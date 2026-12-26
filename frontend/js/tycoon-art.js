// World Tycoon's landmark and space drawings (ADR-0029): original line art made for Qikade (ADR-0019).
// Constant markup only: nothing a player typed ever goes through here.

/** 48 x 48, one per city, drawn with a dark outline set by the caller. */
export const LANDMARKS = {
  "Manila": "<path d=\"M5 18h28l4 8 7 2v10H5z\" fill=\"#ff6a3d\"/><path d=\"M3 13h32v5H3z\" fill=\"#ffd27a\"/><path d=\"M9 21h7v7H9zM19 21h7v7h-7zM29 21h4l3 7h-7z\" fill=\"#5cc8f0\"/><path d=\"M5 31h39v3H5z\" fill=\"#f3ecdf\"/><circle cx=\"13\" cy=\"39\" r=\"5\" fill=\"#433c50\"/><circle cx=\"35\" cy=\"39\" r=\"5\" fill=\"#433c50\"/>",
  "Hanoi": "<path d=\"M21 29h6v14h-6z\" fill=\"#b9a98e\"/><path d=\"M13 20h22v9H13z\" fill=\"#ff6a3d\"/><path d=\"M20 22h8v7h-8z\" fill=\"#ffd27a\"/><path d=\"M5 21q9-2 12-10h14q3 8 12 10-9-1-14-1H19q-5 0-14 1z\" fill=\"#2ec4b6\"/><path d=\"M24 11V5M5 44q10-4 19 0t19 0\" fill=\"none\"/>",
  "Kuala Lumpur": "<path d=\"M5 44h38\" fill=\"none\"/><path d=\"M11 44V19h2v-6h1.5V8h1V3h1v5h1v5H19v6h2v25zM27 44V19h2v-6h1.5V8h1V3h1v5h1v5H35v6h2v25z\" fill=\"#5cc8f0\"/><path d=\"M21 26h6v4h-6z\" fill=\"#f3ecdf\"/><path d=\"M11 26h10M11 33h10M27 26h10M27 33h10\" fill=\"none\"/>",
  "Bangkok": "<path d=\"M6 44v-4h36v4z\" fill=\"#b9a98e\"/><path d=\"M17 40l3-16h8l3 16z\" fill=\"#ffd27a\"/><path d=\"M20 24l2-10h4l2 10z\" fill=\"#f3ecdf\"/><path d=\"M22 14l2-11 2 11z\" fill=\"#ffd27a\"/><path d=\"M7 40l2-10 3-7 3 7 1 10zM32 40l1-10 3-7 3 7 2 10z\" fill=\"#ff8d98\"/>",
  "Singapore": "<path d=\"M13 44l1-22h3l2 22zM29 44l2-30h3l1 30z\" fill=\"#a99bff\"/><path d=\"M4 15q11 2 12 7 1-5 12-7l-6 11H10z\" fill=\"#74e0a2\"/><path d=\"M20 5q12 3 13 9 1-6 12-9l-7 13H27z\" fill=\"#ff8d98\"/><path d=\"M6 44h36\" fill=\"none\"/>",
  "Cairo": "<circle cx=\"36\" cy=\"12\" r=\"6\" fill=\"#ffd27a\"/><path d=\"M2 44l15-24 15 24z\" fill=\"#f2a93b\"/><path d=\"M17 20l15 24H20z\" fill=\"#c97f1c\"/><path d=\"M26 44l10-16 10 16z\" fill=\"#f2a93b\"/>",
  "Athens": "<path d=\"M5 44v-4h38v4z\" fill=\"#b9a98e\"/><path d=\"M8 40V22h4v18zM17 40V22h4v18zM27 40V22h4v18zM36 40V22h4v18z\" fill=\"#f3ecdf\"/><path d=\"M5 22v-5h38v5z\" fill=\"#f3ecdf\"/><path d=\"M6 17L24 6l18 11z\" fill=\"#ffd27a\"/>",
  "Istanbul": "<path d=\"M5 44V13l2.5-8L10 13v31zM38 44V13l2.5-8 2.5 8v31z\" fill=\"#f3ecdf\"/><path d=\"M12 44V30h24v14z\" fill=\"#5cc8f0\"/><path d=\"M13 30q0-12 11-15 11 3 11 15z\" fill=\"#2ec4b6\"/><path d=\"M20 44v-6a4 4 0 0 1 8 0v6z\" fill=\"#433c50\"/><path d=\"M24 15V9\" fill=\"none\"/>",
  "Mumbai": "<path d=\"M7 44V16h34v28H31V31a7 7 0 0 0-14 0v13z\" fill=\"#f2a93b\"/><path d=\"M5 16v-4h38v4z\" fill=\"#ffd27a\"/><path d=\"M8 12V7h5v5zM35 12V7h5v5z\" fill=\"#f2a93b\"/><path d=\"M17 12q7-9 14 0z\" fill=\"#ffd27a\"/><path d=\"M11 22h3v7h-3zM34 22h3v7h-3z\" fill=\"#433c50\"/>",
  "Moscow": "<path d=\"M9 44V24h8v20zM31 44V24h8v20zM19 44V20h10v24z\" fill=\"#ff6a3d\"/><path d=\"M13 24c-7-4-6-10 0-14 6 4 7 10 0 14z\" fill=\"#2ec4b6\"/><path d=\"M35 24c-7-4-6-10 0-14 6 4 7 10 0 14z\" fill=\"#a99bff\"/><path d=\"M24 20c-8-5-7-11 0-17 7 6 8 12 0 17z\" fill=\"#ffd27a\"/><path d=\"M22 44v-8a2 2 0 0 1 4 0v8z\" fill=\"#433c50\"/>",
  "Dubai": "<path d=\"M17 44V29h3V19h2v-9h1.5V3h1v7H26v9h2v10h3v15z\" fill=\"#5cc8f0\"/><path d=\"M5 44V32h8v12zM35 44V36h8v8z\" fill=\"#f2a93b\"/><path d=\"M3 44h42\" fill=\"none\"/>",
  "Mexico City": "<path d=\"M12 44v-6h24v6z\" fill=\"#b9a98e\"/><path d=\"M18 38v-4h12v4z\" fill=\"#f3ecdf\"/><path d=\"M21.5 34l1-18h3l1 18z\" fill=\"#f3ecdf\"/><circle cx=\"24\" cy=\"8\" r=\"3\" fill=\"#ffd27a\"/><path d=\"M24 11l-3 5h6zM22 12q-8-1-10-8 5 4 10 5zM26 12q8-1 10-8-5 4-10 5z\" fill=\"#ffd27a\"/>",
  "Rio": "<path d=\"M2 44q4-13 10-14 6 1 10 14z\" fill=\"#74e0a2\"/><path d=\"M17 44c2-22 7-31 14-31s10 17 13 31z\" fill=\"#2ea36b\"/><path d=\"M11 30L31 13\" fill=\"none\"/><path d=\"M16 21h9v7h-9z\" fill=\"#ff6a3d\"/><path d=\"M20.5 21v-3\" fill=\"none\"/>",
  "Toronto": "<path d=\"M7 44V33h8v11zM33 44V30h8v14z\" fill=\"#a99bff\"/><path d=\"M21 44l2-26h2l2 26z\" fill=\"#f3ecdf\"/><path d=\"M14 18q10-8 20 0-10 7-20 0z\" fill=\"#ff6a3d\"/><path d=\"M23 14V3h2v11z\" fill=\"#b9a98e\"/>",
  "Madrid": "<path d=\"M4 44V20h40v24h-6V33a4 4 0 0 0-8 0v11h-1V29a5 5 0 0 0-10 0v15h-1V33a4 4 0 0 0-8 0v11z\" fill=\"#f3ecdf\"/><path d=\"M4 20v-4h40v4z\" fill=\"#ffd27a\"/><path d=\"M16 16l8-9 8 9z\" fill=\"#ffd27a\"/>",
  "Amsterdam": "<path d=\"M5 38V17l3-3V9h4v5l3 3v21z\" fill=\"#ff6a3d\"/><path d=\"M17 38V15h3v-5h8v5h3v23z\" fill=\"#ffd27a\"/><path d=\"M33 38V19l5-9 5 9v19z\" fill=\"#a99bff\"/><path d=\"M8 20h4v5H8zM8 29h4v5H8zM22 19h4v5h-4zM22 29h4v5h-4zM36 22h4v5h-4zM36 30h4v4h-4z\" fill=\"#f3ecdf\"/><path d=\"M3 38h42v6H3z\" fill=\"#5cc8f0\"/>",
  "Rome": "<path d=\"M5 44V20q19-11 31-6v7q5 1 7 4v19z\" fill=\"#f2a93b\"/><path d=\"M5 31h38M5 22q18-8 31-1\" fill=\"none\"/><path d=\"M9 44v-6a3 3 0 0 1 6 0v6zM18 44v-6a3 3 0 0 1 6 0v6zM27 44v-6a3 3 0 0 1 6 0v6zM36 44v-6a2.5 2.5 0 0 1 5 0v6zM11 28v-2a2 2 0 0 1 4 0v2zM20 28v-2a2 2 0 0 1 4 0v2zM29 28v-2a2 2 0 0 1 4 0v2z\" fill=\"#433c50\"/>",
  "Sydney": "<path d=\"M3 30h42v3H3z\" fill=\"#b9a98e\"/><path d=\"M5 33h6v9H5zM37 33h6v9h-6z\" fill=\"#f2a93b\"/><path d=\"M3 30Q24 2 45 30\" fill=\"none\" stroke-width=\"3.6\"/><path d=\"M12 22v8M18 17v13M24 16v14M30 17v13M36 22v8M13 40q5-3 11 0t11 0\" fill=\"none\"/>",
  "Tokyo": "<path d=\"M11 44L22 9h4l11 35h-7l-6-15-6 15z\" fill=\"#ff6a3d\"/><path d=\"M17 28h14v4H17zM20 17h8v3h-8z\" fill=\"#f3ecdf\"/><path d=\"M24 9V2\" fill=\"none\"/>",
  "London": "<path d=\"M5 44v-9h12v9zM31 44v-9h12v9z\" fill=\"#ffd27a\"/><path d=\"M17 44V15h14v29z\" fill=\"#f2a93b\"/><path d=\"M15 15h18l-2-4H17z\" fill=\"#2ec4b6\"/><path d=\"M18 11l6-9 6 9z\" fill=\"#2ec4b6\"/><circle cx=\"24\" cy=\"21\" r=\"4.5\" fill=\"#f3ecdf\"/><path d=\"M24 18.5V21h2M21 29v12M27 29v12\" fill=\"none\"/>",
  "Paris": "<path d=\"M7 44q12-10 14-25l2-13h2l2 13q2 15 14 25h-9q-2-10-8-10t-8 10z\" fill=\"#f2a93b\"/><path d=\"M17 29h14M19 20h10M24 6V2\" fill=\"none\"/>",
  "New York": "<path d=\"M13 44v-8h20v8z\" fill=\"#b9a98e\"/><path d=\"M17 36l3-17h8l3 17z\" fill=\"#74e0a2\"/><circle cx=\"24\" cy=\"15\" r=\"4\" fill=\"#74e0a2\"/><path d=\"M19 12l-2-4 4 2 1-6 2 6 2-6 1 6 4-2-2 4z\" fill=\"#ffd27a\"/><path d=\"M28 21l7-10 3 2-7 11z\" fill=\"#74e0a2\"/><path d=\"M36 11c3-1 4-5 0-8-3 3-3 7 0 8z\" fill=\"#ffb52e\"/>",
};

/** 24 x 24 line icons for the other spaces. */
export const ICONS = {
  start: "M20 12H5M11 5l-7 7 7 7",
  fund: "M4 8h16v12H4zM4 8l2-4h12l2 4M10 13h4",
  tax: "M12 3l8 9-8 9-8-9zM12 9v6",
  rail: "M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 10h14M9 14h.1M15 14h.1M8 17l-2 4M16 17l2 4",
  chance: "M8 8a4 4 0 1 1 6 3.5c-1.4.9-2 1.6-2 3.5M12 19.5v.5",
  jail: "M4 3h16M4 21h16M6 3v18M10 3v18M14 3v18M18 3v18",
  power: "M13 2L5 14h6l-1 8 9-13h-6z",
  port: "M12 7v14M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 12H4a8 8 0 0 0 16 0h-2M8 11h8",
  park: "M5 16v3M19 16v3M3 16v-4l2-5h14l2 5v4zM3 12h18M7 14h.1M17 14h.1",
  bus: "M5 4h14v13H5zM5 11h14M8 17v3M16 17v3M8 14h.1M16 14h.1",
  water: "M12 3q7 8 7 12a7 7 0 0 1-14 0q0-4 7-12z",
  police: "M12 3l8 3v6q0 6-8 9-8-3-8-9V6zM12 8l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z",
  plane: "M11 3q1-2 2 0v6l8 5v2l-8-2v4l3 2v1l-4-1-4 1v-1l3-2v-4l-8 2v-2l8-5z",
};
