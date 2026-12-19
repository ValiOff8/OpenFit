<script lang="ts">
// Each path describes one side of the figure and the muscle group it highlights.
const shoulders = [
  ['', 'M0 0H12Q10 12 25 17L40 20Q51 24 51 41L54 66Q62 85 60 103L56 123H49L44 103L40 79L33 56L24 82L25 110H0Z'],
  ['', 'M1 0H9L7 11L2 21Z'],
  ['trapezius', 'M10 5Q11 14 32 19L17 22L6 20Z'],
  ['shoulders', 'M32 22Q48 17 50 32Q52 41 48 49L40 40Z'],
  ['shoulders', 'M31 22L40 40Q33 38 30 30L27 24Z'],
  ['forearms', 'M52 68Q62 84 57 106L53 119L52 96L48 83Z'],
  ['forearms', 'M43 76L47 81L52 102L50 116Q44 104 43 76Z']
];
const front = shoulders.concat([
  ['chest', 'M1.4 25Q13 21 25 24L29 31L34 39Q30 48 17 49Q2 49 1.4 44Z'],
  ['biceps', 'M38 41Q49 46 48.5 62L46 73Q37 66 36 51Z'],
  ['triceps', 'M50 46Q54 56 51 65L48 74L49 59Z'],
  ['', 'M33 43L29 59L20 55L26 53L22 51Z'],
  ['abs', 'M1.4 51L14 51L15 61L1.4 59Z M1.4 61L14 63L13 71L1.4 70Z M1.4 72L13 73L12 81L1.4 82Z M1.4 84L12 83L10 100L2 107Z'],
  ['', 'M17 54L26 61L20 78L15 83L17 66Z M16 84L23 78L23 90L11 102Z']
]);
const back = shoulders.concat([
  ['trapezius', 'M1.3 0H10Q9 14 34 20L21 28Q12 32 3 55L1.3 40Z'],
  ['back', 'M28 27L34 40L20 43L14 38L19 31Z'],
  ['back', 'M34 42Q31 51 20 50L15 43L21 45Z'],
  ['back', 'M32 49Q29 57 23 72L13 80L5 56L12 41L19 52Q25 54 32 49Z'],
  ['lower-back', 'M2 56L12 80L10 96L1.6 103Z M13 83L23 75L22 90L12 98Z'],
  ['triceps', 'M38 41L46 48Q46 59 46 71Q39 67 36 53Z M49 48L51 57Q53 65 48 71L47 55Z']
]);
const legs = [
  ['', 'M0 0H27Q37 27 31 50L24 91L25 105Q27 122 18 149L17 166H9L10 146Q2 121 7 105L6 83L2 51L0 39Z'],
  ['', 'M1 1H25L14 19L4 27L2 22Z'],
  ['abductors', 'M29 6Q35 23 31 37L22 27L22 16Z'],
  ['adductors', 'M4 31L18 18L8 53L5 60Z'],
  ['quads', 'M17 29L21 23L22 42L15 74L12 61Z M24 32Q31 38 30 49Q29 66 18 81L19 66Z M10 53L14 78L9 83Q5 73 10 53Z'],
  ['', 'M11 83L18 81L20 90L15 95L11 92Z'],
  ['', 'M10 100L14 121L12 147Q4 113 10 100Z M20 95Q27 118 16 148L17 116Z']
];
const rearLegs = [legs[0],
  ['', 'M1 0H24L14 9L2 15Z'],
  ['glutes', 'M2 18L14 10L24 5Q31 15 30 28Q27 39 10 37L2 32Z'],
  ['hamstrings', 'M30 34Q32 52 20 82L16 67L20 39Z M6 38L17 41L14 64L10 82L5 56Z'],
  ['', 'M12 82L16 74L20 90L10 92Z'],
  ['calves', 'M10 96L15 92L16 117L12 128Q5 121 7 110Z M17 95L21 93Q28 114 18 124L17 111Z'],
  ['', 'M10 130L15 125L14 154Z M19 127L17 147L16 133Z']
];
</script>

<script setup lang="ts">
import { computed, useId } from 'vue';
const props = defineProps<{ group: string; highlight?: string[] }>();
const id = useId();
const diagram = computed(() => {
  switch (props.group) {
    case 'calves': return { parts: rearLegs, box: '-44 78 88 80' };
    case 'glutes': case 'hamstrings': return { parts: rearLegs, box: '-50 0 100 84' };
    case 'quads': case 'adductors': case 'abductors': return { parts: legs, box: '-50 0 100 84' };
    case 'forearms': return { parts: front, box: '-62 27 124 95' };
    case 'abs': return { parts: front, box: '-62 18 124 91' };
    case 'lower-back': return { parts: back, box: '-62 18 124 91' };
    case 'back': case 'trapezius': case 'triceps': return { parts: back, box: '-62 0 124 92' };
    default: return { parts: front, box: '-62 0 124 92' };
  }
});
</script>

<template>
  <svg v-if="group === 'cardio' || group === 'mobility'" aria-hidden="true" class="activity-map" viewBox="0 0 36 36"
    stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none">
    <path v-if="group === 'cardio'" d="M3 14C1 4 13 1 18 9C23 1 35 4 33 14M8 22L18 32L28 22M2 18H13L16 13L20 23L23 18H34"/>
    <g v-else><circle cx="20" cy="6" r="3"/><path d="M3 12H33M18 12L16 21L5 32M16 21H26L29 32"/></g>
  </svg>
  <svg v-else aria-hidden="true" class="muscle-map" :viewBox="diagram.box" preserveAspectRatio="xMidYMax meet">
    <defs>
      <linearGradient :id="id + '-lit'" x2=".25" y2="1">
        <stop stop-color="#b6ddff"/><stop offset=".5" stop-color="#72acff"/><stop offset="1" stop-color="#3463d7"/>
      </linearGradient>
      <linearGradient :id="id + '-dim'" x2=".45" y2="1">
        <stop stop-color="#6b788f"/><stop offset=".9" stop-color="#465369"/>
      </linearGradient>
    </defs>
    <g :id="id + '-half'" stroke="#273143" stroke-width=".8" stroke-linejoin="round">
      <path v-for="([target, path], i) in diagram.parts" :key="i" :d="path"
        :fill="!i ? '#313b4c' : 'url(#' + id + (target === group || highlight?.includes(target) ? '-lit)' : '-dim)')"/>
    </g>
    <use :href="'#' + id + '-half'" transform="scale(-1 1)"/>
  </svg>
</template>
