<script setup lang="ts">
defineProps<{ complete: boolean }>();
</script>

<template>
  <svg viewBox="0 0 240 140" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g v-if="complete" stroke="#148675">
      <path d="M56 123q58-13 125-1l-9 5-104 2Z" fill="#6bd8bc" stroke="none" opacity=".45"/>
      <circle cx="120" cy="68" r="52" stroke-width="3.5" fill="#cbf6e8"/>
      <path d="M73 80q3 27 37 36M77 91q12 19 24 20M145 25q17 7 22 26" stroke="#83dfc2" stroke-width="3"/>
      <path d="M82 52q6-17 26-23" stroke="white" stroke-width="6"/>
      <path d="M94 69l17 17 37-39" stroke-width="11"/>
      <path d="M53 39l-15-9m27-5-8-13M48 54l-14-1m149-17 13-11m-23-4 5-11m13 41 16-3"
        stroke="currentColor" stroke-width="3.5"/>
    </g>
    <g v-else>
      <path d="M127 129c104-2 131-36 59-42" stroke="#528bfa" stroke-width="3.6" stroke-dasharray="1 9"/>
      <path d="M27 120q35-18 159-17l-26 5 35 1-137 18Z" fill="#75b5fa" opacity=".36"/>
      <path d="M48 36 34 22m30 7L58 12m-22 39-17-7" stroke="currentColor" stroke-width="3.6"/>
      <g transform="rotate(-13 115 73)" stroke="#132f58" stroke-width="3">
        <path d="M138 45l13-14q3-4 8-4h22q5 0 8 5l12 24 1 32-14 17h-32l-16-26Z" fill="#7fa7ec"/>
        <path d="M138 45q17-2 33 0l16 27 1 33m-17-60 14-16m2 43 14-16" fill="#4a79c8"/>
        <path d="M143 43l12-12 26 1-11 10Z" fill="#dbeaff" stroke="none"/>
        <path d="M193 75l5-7m-5 14 5-7m-5 14 5-7" stroke-width="1.6"/>
        <path d="M68 61h91q7 12 0 23H68Z" fill="#719fe7"/>
        <path d="M76 65h79l2 5H76Z" fill="#e1eeff" stroke="none"/>
        <path d="M98 81h59m-31-5h22m-44-11h23" stroke-width="1.3"/>
        <path d="M26 56l16-25q2-4 7-4h33l17 27-1 35-17 21H46q-5 0-7-6L26 87Z" fill="#7fa7ec"/>
        <path d="M27 57l34-1 19 28v25H45L27 85Z" fill="#5688d9"/>
        <path d="M27 56l19-28h36L61 56Z" fill="#cfe2ff"/>
        <path d="M80 109V83l18-27M81 29l17 26" fill="#4073c3"/>
        <path d="M32 60v21l8 13m0-45 12-17h19m4 10 5-5" stroke="#e1efff" stroke-width="3.6"/>
        <path d="M48 103l18-15m-10 15 13-11m-4 11 8-7m14-25 7-8m-7 14 7-8m-28-15 8-9" stroke-width="1.3"/>
      </g>
    </g>
  </svg>
</template>

<style scoped>
svg { color: var(--accent); width: min(80%, 250px); height: clamp(100px, 21dvh, 166px); }
</style>
