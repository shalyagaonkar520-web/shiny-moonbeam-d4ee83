// The bot's own sentences in Kannada, for an owner who speaks or writes it.
// Names of hotels and dishes, and figures, stay as they are. Longest first.
const P = [
  ["Today's account", 'ಇಂದಿನ ಲೆಕ್ಕ'], ['Gross sales', 'ಒಟ್ಟು ಮಾರಾಟ'], ['To pay hotels', 'ಹೋಟೆಲ್‌ಗಳಿಗೆ ಕೊಡಬೇಕಾದದ್ದು'], ['Total to hotels', 'ಹೋಟೆಲ್‌ಗಳಿಗೆ ಒಟ್ಟು'], ['To hotels', 'ಹೋಟೆಲ್‌ಗಳಿಗೆ'],
  ['Before rider pay and payment charges.', 'ರೈಡರ್ ಹಣ ಮತ್ತು ಪಾವತಿ ಶುಲ್ಕ ಕಳೆಯುವ ಮೊದಲು.'], ['Profit looks higher than it is.', 'ಲಾಭ ನಿಜಕ್ಕಿಂತ ಹೆಚ್ಚು ಕಾಣುತ್ತಿದೆ.'],
  ['These dishes have no hotel price yet, so nothing is counted for them:', 'ಈ ತಿನಿಸುಗಳಿಗೆ ಹೋಟೆಲ್ ದರ ಇನ್ನೂ ಹಾಕಿಲ್ಲ, ಆದ್ದರಿಂದ ಲೆಕ್ಕಕ್ಕೆ ಬಂದಿಲ್ಲ:'], ['Set them in the panel, Hotel accounts.', 'ಪ್ಯಾನೆಲ್‌ನಲ್ಲಿ Hotel accounts ನಲ್ಲಿ ದರ ಹಾಕಿ.'],
  ['Profit', 'ಲಾಭ'], [/\bFood (₹)/g, 'ಊಟ $1'], [/\bdelivery (₹)/g, 'ಡೆಲಿವರಿ $1'], [/\bpackaging (₹)/g, 'ಪ್ಯಾಕಿಂಗ್ $1'], [/\bdiscounts (-?₹)/g, 'ರಿಯಾಯಿತಿ $1'], [/\bCash (₹)/g, 'ನಗದು $1'], [/\bonline (₹)/g, 'ಆನ್‌ಲೈನ್ $1'],
  [/(\d+) orders? may be repeated and (?:is|are) still counted\. Send \/duplicates to check\./g, '$1 ಆರ್ಡರ್ ಎರಡು ಬಾರಿ ಬಂದಿರಬಹುದು, ಇನ್ನೂ ಲೆಕ್ಕದಲ್ಲಿದೆ. ನೋಡಲು /duplicates ಕಳಿಸಿ.'],
  [/\(not counting (.*?)\)/g, '(ಲೆಕ್ಕಕ್ಕೆ ಸೇರದವು: $1)'], [/(\d+) cancelled/g, '$1 ರದ್ದು'], [/(\d+) removed/g, '$1 ತೆಗೆದದ್ದು'], [/(\d+) orders?\b/g, '$1 ಆರ್ಡರ್'],
  ['No sales in this time.', 'ಈ ಸಮಯದಲ್ಲಿ ಮಾರಾಟ ಇಲ್ಲ.'], ['Yesterday, ', 'ನಿನ್ನೆ, '], ['Today, ', 'ಇಂದು, '],
  ['Save this?', 'ಇದನ್ನು ಉಳಿಸಲೇ?'], ['What is the reason? I save it with the change.', 'ಕಾರಣ ಏನು? ಬದಲಾವಣೆಯ ಜೊತೆ ಕಾರಣವನ್ನೂ ಉಳಿಸುತ್ತೇನೆ.'],
  ['Repeated order', 'ಎರಡು ಬಾರಿ ಬಂದ ಆರ್ಡರ್'], ['Order was cancelled', 'ಆರ್ಡರ್ ರದ್ದಾಗಿದೆ'], ['Reason:', 'ಕಾರಣ:'],
  [/Order (Y?\d+) \((\w+)\) taken from (.+?) instead of (.+?), pay (₹[\d,]+)/g, 'ಆರ್ಡರ್ $1 ($2): $4 ಬದಲು $3 ನಿಂದ ತಂದದ್ದು, ಕೊಡಬೇಕಾದದ್ದು $5'],
  [/Order (Y?\d+) \((\w+)\) not counted, (₹[\d,]+) less sales/g, 'ಆರ್ಡರ್ $1 ($2) ಲೆಕ್ಕಕ್ಕಿಲ್ಲ, ಮಾರಾಟ $3 ಕಡಿಮೆ'], [/Order (Y?\d+) \((\w+)\): pay (.+?) (₹[\d,]+)/g, 'ಆರ್ಡರ್ $1 ($2): $3 ಗೆ ಕೊಡಬೇಕಾದದ್ದು $4'],
  [/: add (₹[\d,]+)/g, ': $1 ಸೇರಿಸಿ'], [/: take off (₹[\d,]+)/g, ': $1 ಕಳೆಯಿರಿ'], [/(.+) price of (.+) is now (₹[\d,]+)/g, '$1: $2 ಹೊಸ ದರ $3'],
  ['Which order is that? Send /orders to see the numbers.', 'ಯಾವ ಆರ್ಡರ್? ಸಂಖ್ಯೆ ನೋಡಲು /orders ಕಳಿಸಿ.'], ['Which hotel is that for?', 'ಯಾವ ಹೋಟೆಲ್‌ಗೆ?'], ['Which order?', 'ಯಾವ ಆರ್ಡರ್?'], ['Which dish?', 'ಯಾವ ತಿನಿಸು?'],
  [/Which hotel was order (\w+) taken from\?/g, 'ಆರ್ಡರ್ $1 ಯಾವ ಹೋಟೆಲ್‌ನಿಂದ ತಂದದ್ದು?'], [/Which hotel made order (\w+)\?/g, 'ಆರ್ಡರ್ $1 ಯಾವ ಹೋಟೆಲ್ ಮಾಡಿದ್ದು?'],
  [/How much should I give (.+?) for order (\w+)\? I do not have their price for (.+)\./g, 'ಆರ್ಡರ್ $2 ಗೆ $1 ಗೆ ಎಷ್ಟು ಕೊಡಬೇಕು? $3 ಗೆ ಅವರ ದರ ನನ್ನ ಬಳಿ ಇಲ್ಲ.'],
  [/How much should I give (.+?) for order (\w+), and why\? Send only the reason to use their own prices\./g, 'ಆರ್ಡರ್ $2 ಗೆ $1 ಗೆ ಎಷ್ಟು ಕೊಡಬೇಕು, ಯಾಕೆ? ಅವರದೇ ದರ ಬಳಸಲು ಕಾರಣ ಮಾತ್ರ ಕಳಿಸಿ.'],
  [/How much should (.+?) get for order (\w+), and why\? For example: .*/g, 'ಆರ್ಡರ್ $2 ಗೆ $1 ಗೆ ಎಷ್ಟು ಕೊಡಬೇಕು, ಯಾಕೆ? ಮೊತ್ತ ಮತ್ತು ಕಾರಣ ಹೇಳಿ.'], [/How much should I pay for order (\w+)\?/g, 'ಆರ್ಡರ್ $1 ಗೆ ಎಷ್ಟು ಕೊಡಬೇಕು?'],
  [/How much should I add or take off for (.+?)\?/g, '$1 ಗೆ ಎಷ್ಟು ಸೇರಿಸಬೇಕು ಅಥವಾ ಕಳೆಯಬೇಕು?'], [/How much should I take off (.+?), and why\? For example: .*/g, '$1 ಗೆ ಎಷ್ಟು ಕಳೆಯಬೇಕು, ಯಾಕೆ?'], [/How much should I add for (.+?), and why\? For example: .*/g, '$1 ಗೆ ಎಷ್ಟು ಸೇರಿಸಬೇಕು, ಯಾಕೆ?'],
  [/What is (.+?)'s price for one (.+?), and why\? It is now (.+?)\. The new price is used from now on\./g, '$1 ನಲ್ಲಿ ಒಂದು $2 ದರ ಎಷ್ಟು, ಯಾಕೆ ಬದಲಾವಣೆ? ಈಗಿನ ದರ: $3. ಹೊಸ ದರ ಇನ್ನು ಮುಂದೆ ಬಳಸಲಾಗುತ್ತದೆ.'],
  [/Why should order (\w+) not be counted\?/g, 'ಆರ್ಡರ್ $1 ಅನ್ನು ಯಾಕೆ ಲೆಕ್ಕಕ್ಕೆ ತೆಗೆದುಕೊಳ್ಳಬಾರದು?'], [/Send the amount as a number, and the reason\. For example: .*/g, 'ಮೊತ್ತ ಮತ್ತು ಕಾರಣ ಎರಡನ್ನೂ ಹೇಳಿ.'],
  ['Send "stop" to leave it.', 'ಬೇಡವಾದರೆ "ಬೇಡ" ಎಂದು ಕಳಿಸಿ.'], ['Left as it was. Nothing was changed.', 'ಹಾಗೇ ಬಿಟ್ಟಿದ್ದೇನೆ. ಏನೂ ಬದಲಾಗಿಲ್ಲ.'],
  ['What should I change?', 'ಏನು ಬದಲಾಯಿಸಬೇಕು?'], ['Customer paid', 'ಗ್ರಾಹಕರು ಕೊಟ್ಟದ್ದು'], ['hotel gets', 'ಹೋಟೆಲ್‌ಗೆ'], ['Choose a hotel.', 'ಹೋಟೆಲ್ ಆಯ್ಕೆ ಮಾಡಿ.'], [/Hotel accounts, /g, 'ಹೋಟೆಲ್ ಲೆಕ್ಕ, '],
  [/No repeated orders found on /g, 'ಎರಡು ಬಾರಿ ಬಂದ ಆರ್ಡರ್ ಇಲ್ಲ: '], [/No changes on /g, 'ಬದಲಾವಣೆ ಇಲ್ಲ: '], [/No orders on this day\./g, 'ಈ ದಿನ ಆರ್ಡರ್ ಇಲ್ಲ.'], [/No orders on /g, 'ಆರ್ಡರ್ ಇಲ್ಲ: '], ['No price yet, NOT in the total:', 'ದರ ಹಾಕಿಲ್ಲ, ಮೊತ್ತದಲ್ಲಿ ಸೇರಿಲ್ಲ:'],
  ['<b>TOTAL:', '<b>ಒಟ್ಟು:'], ['<b>Changes', '<b>ಬದಲಾವಣೆಗಳು'], ['<b>Orders,', '<b>ಆರ್ಡರ್‌ಗಳು,'], ['<b>Order ', '<b>ಆರ್ಡರ್ '],
  ['✅ Saved. It shows in the panel too.', '✅ ಉಳಿಸಿದ್ದೇನೆ. ಪ್ಯಾನೆಲ್‌ನಲ್ಲೂ ಕಾಣುತ್ತದೆ.'], ['Cancelled. Nothing was saved.', 'ರದ್ದು ಮಾಡಿದ್ದೇನೆ. ಏನೂ ಉಳಿಸಿಲ್ಲ.'], ['↩️ Undone.', '↩️ ಹಿಂದಿನಂತೆ ಮಾಡಿದ್ದೇನೆ.'], ['This was already handled.', 'ಇದು ಈಗಾಗಲೇ ಮುಗಿದಿದೆ.'], ['This is too old. Please tell me again.', 'ಇದು ಹಳೆಯದು. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.'],
  ['Sorry, I did not get that. Ask me about sales, or tell me what to correct.', 'ಕ್ಷಮಿಸಿ, ಅರ್ಥವಾಗಲಿಲ್ಲ. ಮಾರಾಟದ ಬಗ್ಗೆ ಕೇಳಿ, ಅಥವಾ ಏನು ಸರಿಪಡಿಸಬೇಕು ಹೇಳಿ.'],
  [/The AI did not answer, so I could not read that\. Nothing was changed\. These still work:/g, 'AI ಉತ್ತರ ಕೊಡಲಿಲ್ಲ. ಏನೂ ಬದಲಾಗಿಲ್ಲ. ಸ್ವಲ್ಪ ಹೊತ್ತಿನ ನಂತರ ಮತ್ತೆ ಹೇಳಿ. ಇವು ಕೆಲಸ ಮಾಡುತ್ತವೆ:'],
  [/^Hi(?: [^!]*)?! 👋 .*/g, 'ನಮಸ್ಕಾರ! 👋 ನಾನು Minto ಲೆಕ್ಕ ನೋಡಿಕೊಳ್ಳುತ್ತೇನೆ. ಇಂದಿನ ಮಾರಾಟದ ಬಗ್ಗೆ ಕೇಳಿ, ಅಥವಾ ಯಾವ ಆರ್ಡರ್ ಎರಡು ಬಾರಿ ಬಂತು, ರದ್ದಾಯ್ತು, ಬೇರೆ ಹೋಟೆಲ್‌ನಿಂದ ತಂದಿರಿ ಎಂದು ಹೇಳಿ.'],
];
const BUTTONS = [['✅ Save', '✅ ಉಳಿಸಿ'], ['Edit or cancel an order', 'ಆರ್ಡರ್ ಬದಲಿಸಿ / ರದ್ದು ಮಾಡಿ'], ['Hotel accounts', 'ಹೋಟೆಲ್ ಲೆಕ್ಕ'], ['Changes', 'ಬದಲಾವಣೆಗಳು'], ['Change a dish price', 'ತಿನಿಸಿನ ದರ ಬದಲಿಸಿ'], ['Add money', 'ಹಣ ಸೇರಿಸಿ'], ['Take off', 'ಕಳೆಯಿರಿ'], ['Day before', 'ಹಿಂದಿನ ದಿನ'], ['Next day', 'ಮುಂದಿನ ದಿನ'], ['All hotels', 'ಎಲ್ಲಾ ಹೋಟೆಲ್'], ['❌ Cancelled', '❌ ರದ್ದಾಗಿದೆ'], ['🔁 Repeated', '🔁 ಎರಡು ಬಾರಿ'], ['Change what the hotel gets', 'ಹೋಟೆಲ್‌ಗೆ ಕೊಡುವ ಹಣ ಬದಲಿಸಿ'], ['Taken from another hotel', 'ಬೇರೆ ಹೋಟೆಲ್‌ನಿಂದ ತಂದದ್ದು'], ['Do not count, other reason', 'ಲೆಕ್ಕ ಬೇಡ, ಬೇರೆ ಕಾರಣ'], [/^Undo /, 'ಹಿಂದಿನಂತೆ ಮಾಡಿ '], [/^Cancel$/, 'ಬೇಡ']];
const swap = (s, list) => list.reduce((t, [a, b]) => (typeof a === 'string' ? t.split(a).join(b) : t.replace(a, b)), String(s || ''));
export const kannada = (s) => swap(s, P);
export const kannadaButtons = (rows) => rows.map((r) => r.map((b) => ({ ...b, text: swap(b.text, BUTTONS) })));
