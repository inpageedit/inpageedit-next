<template>
  <div class="ipe-gallery">
    <figure
      v-for="item in items"
      :key="item.src"
      class="gallery-item"
      :style="{ width: size + 'px' }"
    >
      <a
        class="gallery-image"
        :style="{ height: size + 'px' }"
        :href="item.href === false ? undefined : item.href || item.src"
        :target="item.href === false ? undefined : '_blank'"
        rel="noopener noreferrer"
      >
        <img :src="item.src" loading="lazy" :alt="item.alt" />
      </a>
      <figcaption>{{ item.caption ?? fileName(item.src) }}</figcaption>
    </figure>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    items: GalleryItem[]
    size?: number
  }>(),
  {
    size: 150,
  }
)

interface GalleryItem {
  src: string
  alt?: string
  href?: string | false
  /** Shown under the image; defaults to the file name */
  caption?: string
}

const fileName = (src: string) => decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() || '')
</script>

<style lang="scss">
.ipe-gallery {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;

  .gallery-item {
    margin: 0;
  }

  .gallery-image {
    background-color: rgba(100, 100, 100, 0.1);
    padding: 1rem;
    border-radius: 0.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;

    img {
      object-fit: cover;
      width: 100%;
      height: auto;
      max-width: 100%;
      max-height: 100%;
    }
  }

  figcaption {
    margin-top: 0.25rem;
    font-size: 0.75rem;
    line-height: 1.4;
    color: var(--vp-c-text-2);
    text-align: center;
    word-break: break-all;
  }
}
</style>
