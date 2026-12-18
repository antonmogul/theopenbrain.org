<template>
  <!-- subSection -->
  <div
    v-for="(subSections, subIndex) in paragraph.subSection"
    :key="subSections.id"
    :id="subSections.id"
    class="sub"
  >
    <StartEndIcon :paragraph="subSections" art="start" />
    <IllustrationInline
      v-if="inlineFigureFor(subSections)"
      :animation-id="inlineFigureFor(subSections)"
    />
    <span
      :id="
        subSections?.animation?.name &&
        'triggerAnimation' + subSections?.animation?.name
      "
      :class="
        subSections?.animation?.name ? 'animationTrigger block noHighlight' : ''
      "
      :data-figure-hold="subSections?.animation?.hold"
      :data-figure-room="subSections?.animation?.room"
    >
      <!-- subSection title -->
      <span :id="subSections?.title ? toSlug(subSections?.title) : ''" />

      <!-- SubSection title - editable for creators -->
      <EditableBlock
        v-if="isCreator"
        :content="subSections.title"
        :paragraph-id="`subsection-title-${subSections.id}`"
        :block-id="subSections.id"
        :is-creator="isCreator"
        tag="h3"
        :class-name="
          subSections.animationAnchor
            ? 'subT pt-[100vh] animationScrollAnchor'
            : 'subT'
        "
        @save="
          (edit) =>
            handleSave({
              ...edit,
              paragraphId: subSections.id,
              type: 'subsection-title',
            })
        "
      />
      <h3
        v-else
        :id="
          subSections.animationAnchor ? 'anchor' + subSections.animation.id : ''
        "
        class="subT"
        :class="
          subSections.animationAnchor ? 'pt-[100vh] animationScrollAnchor' : ''
        "
      >
        {{ subSections.title }}
      </h3>
      <slot name="after-paragraph" :paragraph-id="subSections.id" />

      <!-- subSection paragraph -->
      <template
        v-for="subParagraph in subSections.paragraphs"
        :key="subParagraph.id"
      >
        <StartEndIcon :paragraph="subParagraph" art="start" />
        <span
          :id="
            subParagraph?.animation?.name &&
            'triggerAnimation' + subParagraph?.animation?.name
          "
          :class="
            subParagraph?.animation?.name
              ? 'animationTrigger block noHighlight'
              : ''
          "
          :data-figure-hold="subParagraph?.animation?.hold"
          :data-figure-room="
            subParagraph?.animation?.room ?? subParagraph?.room
          "
        >
          <template
            v-if="
              subParagraph?.type != 'breakVideo' &&
              subParagraph?.type != 'breakSection'
            "
          >
            <div
              v-if="showMarkers && subParagraph?.animation?.transition"
              class="marker-start"
            />
            <div
              v-if="subParagraph?.animation?.transition"
              :id="
                subParagraph?.animation &&
                'triggerAnimation' +
                  subParagraph?.animation?.name +
                  'Transition'
              "
              :class="
                subParagraph?.animation?.name + 'Transition'
                  ? 'animationTrigger animationScrollAnchor block noHighlight'
                  : ''
              "
              class="transition left-0 w-full h-[50vh] bg-green-"
            />

            <!-- Interactive widget placed in the prose (OPENBRAIN-21);
                 data-timeline-id for the chapter timeline (OPENBRAIN-128) -->
            <WidgetBreakout
              v-if="subParagraph.type === 'widget'"
              :placement="subParagraph.widget"
              :data-timeline-id="subParagraph.id"
            />
            <!-- SubSection paragraph - editable for creators -->
            <EditableBlock
              v-else-if="
                !subParagraph.subSubSection && !subParagraph.type && isCreator
              "
              :content="subParagraph.text"
              :paragraph-id="subParagraph.id"
              :is-creator="isCreator"
              tag="p"
              class-name="subP"
              @save="handleSave"
              can-figure
            />
            <div
              v-else-if="!subParagraph.subSubSection && !subParagraph.type"
              :id="subParagraph.id"
              :data-paragraph-id="subParagraph.id"
              :key="subParagraph.id"
              class="subP"
              v-html="subParagraph.text"
            />
            <SubSubSection
              v-else-if="subParagraph.subSubSection && !subParagraph.type"
              :key="subParagraph.title"
              :chapter-index="index"
              :sub-index="subIndex"
              :sub-paragraph="subParagraph"
              :is-creator="isCreator"
              @save="handleSave"
            >
              <template #after-paragraph="anchor">
                <slot name="after-paragraph" v-bind="anchor" />
              </template>
            </SubSubSection>
            <!-- A paragraph's own figure comes before its image, as in the pane, so figure numbers read in order on a phone (OPENBRAIN-79). -->
            <IllustrationInline
              v-if="inlineFigureFor(subParagraph)"
              :key="'inline' + subParagraph.id"
              :animation-id="inlineFigureFor(subParagraph)"
            />
            <InlineImages
              :paragraph="subParagraph"
              :key="'images' + subParagraph.id"
              v-if="subParagraph.img"
            />
            <VideoEmbed v-if="subParagraph.video" :video="subParagraph.video" />
            <FullScreenIllustration
              :key="subParagraph.animationFull"
              v-if="subParagraph.animationFull"
              :paragraph="subParagraph"
            />
          </template>
          <StartEndIcon :paragraph="subParagraph" art="end" />
          <!-- subSection Break -->
          <BreakImages
            v-if="subParagraph?.type === 'breakVideo'"
            :key="subParagraph.id"
            :title="subParagraph.title"
            :text="subParagraph.text"
            :video="subParagraph.video"
            :slug="subParagraph.videoSlug || 'placeholder'"
            :data-timeline-id="subParagraph.id"
          />
          <BreakSection
            v-else-if="subParagraph.type === 'breakSection'"
            :key="subParagraph.title"
            :content="subParagraph"
            :data-timeline-id="subParagraph.id"
          />
        </span>
        <StartEndIcon :paragraph="subParagraph" art="end" />
        <slot name="after-paragraph" :paragraph-id="subParagraph.id" />
        <FullScreenIllustration
          :key="subSections.animationFull"
          v-if="subSections.animationFull"
          :paragraph="subSections"
        />
      </template>
    </span>
    <StartEndIcon :paragraph="subSections" art="end" />
  </div>
</template>

<script setup>
import { inject, defineAsyncComponent } from "vue";
import { markersEnabled } from "@/helper/debugFlags";
import SubSubSection from "./SubSubSection.vue";

// Scroll-trigger markers render only with ?markers=1 (OPENBRAIN-31).
const showMarkers = markersEnabled();
import BreakImages from "./BreakImages.vue";
import BreakSection from "./BreakSection.vue";
// The editor (TipTap, ~400 KB) loads only when a creator edits: readers
// never render it (OPENBRAIN-166).
const EditableBlock = defineAsyncComponent(() => import("./EditableBlock.vue"));
import WidgetBreakout from "./WidgetBreakout.vue";

import { toSlug } from "@/helper/general.js";
import InlineImages from "./InlineImages.vue";
import VideoEmbed from "./VideoEmbed.vue";
import FullScreenIllustration from "../Illus/FullScreenIllustration.vue";
import IllustrationInline from "../Illus/IllustrationInline.vue";
import StartEndIcon from "../../UI/StartEndIcon.vue";
import { useInlineFigureFor } from "@/composables/useInlineFigures";

// Below the desktop pane's breakpoint, render trigger figures inline.
// Inline below the two-column breakpoint, and inside a floating breakout box
// (it covers the figure pane): OPENBRAIN-91.
// Draw a figure here only where it first appears (below 1024px).
const inlineFigureFor = useInlineFigureFor();

defineProps({
  paragraph: Object,
  index: Number,
  isCreator: {
    type: Boolean,
    default: false,
  },
});

defineEmits(["save"]);

// Get save handler from parent
const saveContent = inject("saveContent", null);

// One save, returned so EditableBlock can show a failure; not re-emitted
// (SectionComp and TextComp used to save the same row again — OPENBRAIN-58).
const handleSave = (edit) =>
  saveContent({ ...edit, type: edit.type || "paragraph" });
</script>

<style scoped></style>
