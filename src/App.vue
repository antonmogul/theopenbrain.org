<script setup>
import { RouterView, useRoute } from "vue-router";
import NavDrawer from "./components/Navigation/NavDrawer.vue";
import MenuAuth from "./components/Navigation/MenuAuth.vue";
import FeedbackDialog from "./components/feedback/FeedbackDialog.vue";
import ConfirmHost from "./components/dashboard/shared/ConfirmHost.vue";
import NoticeHost from "./components/dashboard/shared/NoticeHost.vue";
import { onBeforeUnmount, ref, watch } from "vue";
import { watchDebounced } from "@vueuse/core";
import { useGeneral } from "@/stores";

const route = useRoute();
const resize = ref(0);
const store = useGeneral();

const onResize = () => {
  resize.value = 1;
  let resizeTimer;
  if (document.body.classList.contains("resize-animation-stopper")) return;
  document.body.classList.add("resize-animation-stopper");
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resize.value = 0;
  }, 400);
};

watchDebounced(
  resize,
  () => {
    document.body.classList.remove("resize-animation-stopper");
  },
  { debounce: 1000 }
);

watch(route, (to, from) => {
  if (from.name !== "chapter") {
    store.isNextBack = false;
  } else {
    store.isNextBack = true;
  }
});

window.addEventListener("resize", onResize);

onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
});
</script>

<template>
  <div class="text-base cursor-default font-sans">
    <div class="bg-img" />
    <!-- No blur-md / grayscale-0 on the page while the menu is open
         (OPENBRAIN-145): a `filter` on this zero-height root, together with
         the drawer's overflow lock on <html>, collapsed the document to one
         screen and the reader lost its place (Stuart, 7 Oct: closing the
         menu "brings me back to the very top of the chapter"). The drawer's
         backdrop blurs the page with backdrop-filter instead. -->
    <RouterView
      v-slot="{ Component }"
      class="z-0 duration-300"
      :class="store.activeMenu ? 'pointer-events-none' : ''"
    >
      <transition :name="route.meta?.transitionName || 'routeT'">
        <component
          :is="Component"
          :key="route.name === 'chapter-editor' ? route.params.slug : undefined"
        />
      </transition>
    </RouterView>
    <NavDrawer />
    <MenuAuth />
    <!-- "Send feedback", opened from anywhere (useFeedback) -->
    <FeedbackDialog />
    <!-- The app's one confirm dialog and one notice (askToConfirm, notify) -->
    <ConfirmHost />
    <NoticeHost />
  </div>
</template>

<style scoped>
.noPointer {
  pointer-events: none !important;
}

.routeT-leave-active,
.routeT-enter-active {
  /* transition: opacity -webkit-filter 4s; */
  transition: opacity 0.3s;
  filter: blur(0);
  width: 100vw;
}

.routeT-enter-active {
  transition-delay: 0.3s;
}

.routeT-enter-from,
.routeT-leave-to {
  opacity: 0;
  filter: blur(2px);
}

.aboutLeave-enter-active {
  transition: all 0.3s linear;
}
.aboutLeave-leave-active {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 49;
  transition: all 0.3s linear;
}

.aboutLeave-leave-from {
  filter: blur(30px);
  transform: translateX(0%);
}

.aboutLeave-leave-to {
  filter: blur(30px);
  transform: translateX(-100%);
}

.aboutLeave-enter-from {
  filter: blur(30px);
  transform: translateX(0%);
}

.aboutTo-enter-active {
  transition: all 0.3s linear;
  position: fixed;
  top: 0;
  left: 0;
  z-index: 49;
}
.aboutTo-leave-active {
  transition: all 0.3s linear;
  filter: blur(30px) grayscale(1);
}

.aboutTo-enter-from {
  transform: translateX(-100%);
}
.aboutTo-leave-to {
  transform: translateX(0%);
  filter: blur(10px) grayscale(1);
  opacity: 0;
}
</style>
