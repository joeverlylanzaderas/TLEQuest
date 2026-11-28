// Tiny sound manager for the table-setting game + guide (expo-audio).
// Every call is wrapped in try/catch: a sound problem must never break the game.
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

export type Sfx = 'tap' | 'pick' | 'snap' | 'wrong' | 'win';

const SOURCES: Record<Sfx, number> = {
  tap: require('../../assets/sounds/tap.mp3'),
  pick: require('../../assets/sounds/pick.mp3'),
  snap: require('../../assets/sounds/snap.mp3'),
  wrong: require('../../assets/sounds/wrong.mp3'),
  win: require('../../assets/sounds/win.mp3'),
};
const BGM_SOURCE: number = require('../../assets/sounds/bgm.mp3');

const MUTE_KEY = 'tlequest_sound_muted';
const BGM_VOLUME = 0.35;
const SFX_VOLUME = 0.8;

let muted = false;
let loaded = false;
let modeSet = false;
let bgm: AudioPlayer | null = null;
let bgmWanted = false;
const sfx: Partial<Record<Sfx, AudioPlayer>> = {};
const listeners = new Set<(m: boolean) => void>();

try {
  muted = SecureStore.getItem(MUTE_KEY) === '1';
} catch {}

function ensure() {
  if (loaded) return;
  loaded = true;
  try {
    if (!modeSet) {
      modeSet = true;
      setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
    (Object.keys(SOURCES) as Sfx[]).forEach((k) => {
      const p = createAudioPlayer(SOURCES[k]);
      p.volume = SFX_VOLUME;
      sfx[k] = p;
    });
    bgm = createAudioPlayer(BGM_SOURCE);
    bgm.loop = true;
    bgm.volume = BGM_VOLUME;
  } catch {}
}

export function isMuted() {
  return muted;
}

export function playSfx(name: Sfx) {
  if (muted) return;
  try {
    ensure();
    const p = sfx[name];
    if (!p) return;
    Promise.resolve(p.seekTo(0)).catch(() => {});
    p.play();
  } catch {}
}

export function startBgm() {
  bgmWanted = true;
  if (muted) return;
  try {
    ensure();
    bgm?.play();
  } catch {}
}

export function pauseBgm() {
  try {
    bgm?.pause();
  } catch {}
}

export function resumeBgm() {
  if (muted || !bgmWanted) return;
  try {
    bgm?.play();
  } catch {}
}

export function stopBgm() {
  bgmWanted = false;
  try {
    bgm?.pause(); // no seekTo: the player is released right after, and seekTo is async
  } catch {}
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    SecureStore.setItemAsync(MUTE_KEY, m ? '1' : '0').catch(() => {});
  } catch {}
  if (m) pauseBgm();
  else resumeBgm();
  listeners.forEach((l) => l(m));
}

export function releaseSounds() {
  try {
    bgm?.release();
    (Object.keys(sfx) as Sfx[]).forEach((k) => sfx[k]?.release());
  } catch {}
  bgm = null;
  (Object.keys(sfx) as Sfx[]).forEach((k) => delete sfx[k]);
  loaded = false;
  bgmWanted = false;
}

/**
 * Screen hook: plays BGM while mounted (pauses when the app goes to background),
 * and gives the mute state + toggle for a header button.
 */
export function useGameSound(withMusic = true) {
  const [m, setM] = useState(muted);

  useEffect(() => {
    listeners.add(setM);
    setM(muted);
    return () => {
      listeners.delete(setM);
    };
  }, []);

  useEffect(() => {
    if (!withMusic) return;
    startBgm();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') resumeBgm();
      else pauseBgm();
    });
    return () => {
      sub.remove();
      stopBgm();
      releaseSounds();
    };
  }, [withMusic]);

  const toggle = useCallback(() => {
    setMuted(!muted);
    if (muted) return; // now muted: no click
    playSfx('tap');
  }, []);

  return { muted: m, toggle };
}
