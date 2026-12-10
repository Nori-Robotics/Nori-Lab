<script setup>
import { ref, useId } from "vue";
import { withBase } from "vitepress";

defineProps({
  src: { type: String, required: true },
  alt: { type: String, required: true },
});

const dialog = ref(null);
const trigger = ref(null);
const captionId = useId();
</script>

<template>
  <figure class="preview">
    <button ref="trigger" type="button" class="preview-trigger" aria-haspopup="dialog"
      :aria-label="'Enlarge image. ' + alt" @click="dialog.showModal()">
      <img :src="withBase(src)" :alt="alt" width="240" loading="lazy">
    </button>
    <figcaption><slot /></figcaption>

    <dialog ref="dialog" class="lightbox" aria-label="Enlarged calibration image"
      :aria-describedby="captionId" @click.self="dialog.close()"
      @close="trigger.focus({ preventScroll: true })">
      <div class="lightbox-content">
        <img class="lightbox-image" :src="withBase(src)" :alt="alt" loading="lazy">
        <div class="lightbox-caption">
          <div :id="captionId"><slot /></div>
          <button type="button" class="lightbox-close" autofocus @click="dialog.close()">Close</button>
        </div>
      </div>
    </dialog>
  </figure>
</template>

<style scoped>
.preview {
  flex: 0 1 240px;
  min-width: 0;
  margin: 0;
}

.preview-trigger {
  display: block;
  max-width: 100%;
  cursor: zoom-in;
}

.preview-trigger img {
  border-radius: 4px;
}

figcaption {
  margin-top: 6px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.45;
}

.lightbox {
  width: min(1100px, calc(100% - 32px));
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 0;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}

.lightbox::backdrop {
  background: rgb(0 0 0 / 75%);
}

.lightbox-image {
  width: 100%;
  max-height: max(6rem, calc(100dvh - 10rem));
  object-fit: contain;
}

.lightbox-caption {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-top: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.lightbox-close {
  flex: none;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  cursor: pointer;
}
</style>
