// Test de l'adresse signée des vidéos du club (supabase/functions/video-club/signer.ts, 17/12) : même jeton que le calcul
// de référence en Python (hmac + base64.urlsafe_b64encode(...).rstrip(b"=")), fin de validité 4 h au quart d'heure
// supérieur et jamais plus de 6 h, codes et réglages refusés.
//
//   npx jiti tools/test-video-club.ts
import assert from 'node:assert/strict'
import { adresseSignee, finDeValidite, jeton, origineWorker } from '../supabase/functions/video-club/signer'

const SECRET = 'secret-essai-0123456789'
// Référence : python3 -c "import hmac,hashlib,base64; print(base64.urlsafe_b64encode(hmac.new(b'secret-essai-0123456789',
// b'WAGRQWH.1797540300', hashlib.sha256).digest()).rstrip(b'=').decode())"
assert.equal(await jeton(SECRET, 'WAGRQWH', 1797540300), '6jM0RNdyg0cz84-X86fnTkerNeLEjeRfFt6LJGC61U0')
assert.equal(await jeton(`  ${SECRET}\n`, 'WAGRQWH', 1797540300), '6jM0RNdyg0cz84-X86fnTkerNeLEjeRfFt6LJGC61U0') // espaces retirés
assert.equal((await jeton(SECRET, 'WAGRQWH', 1)).length, 43)

// Fin de validité
assert.equal(finDeValidite(1797525001), 1797540300) // + 4 h = …39 401 → quart d'heure supérieur …40 300
assert.equal(finDeValidite(1797525000), 1797539400) // déjà sur un quart d'heure
assert.equal(finDeValidite(1797525900) % 900, 0)
for (const t of [0, 1, 899, 1797525000]) assert.ok(finDeValidite(t) - t <= 6 * 3600 && finDeValidite(t) - t >= 4 * 3600)

// Origine du Worker
assert.equal(origineWorker('https://matchs.nextar.fr'), 'https://matchs.nextar.fr')
assert.equal(origineWorker('https://matchs.nextar.fr/'), 'https://matchs.nextar.fr')
assert.equal(origineWorker('http://matchs.nextar.fr'), undefined)
assert.equal(origineWorker('https://matchs.nextar.fr/cl'), undefined)
assert.equal(origineWorker('https://matchs.nextar.fr/?x=1'), undefined)
assert.equal(origineWorker(undefined), undefined)

// Adresse complète
const r = await adresseSignee('https://matchs.nextar.fr', SECRET, 'WAGRQWH', 1797525001)
assert.deepEqual(r, { url: 'https://matchs.nextar.fr/cl/WAGRQWH.mp4?e=1797540300&t=6jM0RNdyg0cz84-X86fnTkerNeLEjeRfFt6LJGC61U0', fin: 1797540300 })
assert.equal(await adresseSignee('https://matchs.nextar.fr', SECRET, 'wagrqwh', 0), undefined) // minuscules
assert.equal(await adresseSignee('https://matchs.nextar.fr', SECRET, 'ESSAI1-abc', 0), undefined)
assert.equal(await adresseSignee('https://matchs.nextar.fr', 'court', 'WAGRQWH', 0), undefined) // secret trop court
assert.equal(await adresseSignee(undefined, SECRET, 'WAGRQWH', 0), undefined)

console.log('test-video-club : OK')
