import fs from 'node:fs'
import {verifyMotion} from '../maya-identidade/verify-motion.mjs'
import {prepare,arm} from './body.js'
const raw=fs.readFileSync('pigment.bin')
const groups=JSON.parse(fs.readFileSync('groups.json'))
verifyMotion(prepare(new DataView(raw.buffer,raw.byteOffset,raw.byteLength),groups),arm)
