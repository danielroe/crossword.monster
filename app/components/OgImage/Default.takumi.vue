<script setup>
defineProps({
  title: {
    type: String,
    required: false,
    default: 'crossword.monster',
  },
  description: {
    type: String,
    required: false,
  },
})
</script>

<template>
  <div
    class="w-full h-full flex flex-col justify-center items-center relative p-10 lg:p-[60px] bg-white text-neutral-900"
    style="font-family: Inter, sans-serif"
  >
    <div
      class="absolute top-0 left-0 right-0 bottom-0"
      style="background-image: radial-gradient(at 100% 100%, rgba(255, 184, 106, 0.3), transparent)"
    />
    <div
      class="absolute top-0 left-0 right-0 bottom-0"
      style="background-image: radial-gradient(at 0% 0%, rgba(255, 184, 106, 0.15), transparent)"
    />

    <div class="relative flex flex-col items-center text-center gap-6 lg:gap-8">
      <div class="flex items-center gap-4">
        <svg
          viewBox="0 0 128 128"
          class="w-12 h-12 lg:w-16 lg:h-16"
        >
          <rect
            width="128"
            height="128"
            rx="28"
            fill="#ffb86a"
          />
          <g fill="#7e2a0c">
            <path d="M30.47 104.24h13.39v13.39H30.47zm53.57 0h13.39v13.39H84.04z" />
            <path d="M30.48 10.51h13.39V23.9H30.48zm53.56 0h13.39V23.9H84.04z" />
            <path d="M97.46 64.08V37.3H84.04V23.9H70.65v13.4H57.26V23.9H43.87v13.4H30.48v26.78H17.09v13.39h13.39v13.4h13.39v13.38h13.39V90.87h13.39v13.38h13.39V90.87h13.42v-13.4h13.37V64.08zm-40.21 0H43.86V50.69h13.39zm26.78 0H70.64V50.69h13.39z" />
            <path d="M110.82 37.29h13.4v26.8h-13.4z" />
            <path d="M3.7 37.28h13.4v26.8H3.7z" />
          </g>
        </svg>
        <span class="text-[32px] lg:text-[42px] font-bold tracking-tight">
          crossword<span style="color: #f97316">.monster</span>
        </span>
      </div>

      <h1
        class="text-[48px] lg:text-[72px] font-bold m-0 leading-tight max-w-[700px] lg:max-w-[1000px]"
        style="display: block; line-clamp: 3; text-overflow: ellipsis; text-wrap: balance;"
      >
        {{ title }}
      </h1>

      <p
        v-if="description"
        class="text-[24px] lg:text-[32px] opacity-70 max-w-[650px] lg:max-w-[900px] leading-relaxed"
      >
        {{ description }}
      </p>
    </div>
  </div>
</template>
