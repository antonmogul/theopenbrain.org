<template>
  <div
    :id="subParagraph.animation ? 'trigger' + subParagraph.animation?.id : ''"
    :class="subParagraph.animation ? 'animationTrigger' : ''"
    :data-figure-hold="subParagraph.animation?.hold"
    :data-figure-room="subParagraph.animation?.room"
  >
    <StartEndIcon :paragraph="subParagraph" art="start" />
    <template
      v-for="subSubSection in subParagraph.subSubSection"
      :key="subSubSection.title"
    >
      <StartEndIcon :paragraph="subSubSection" art="start" />
      <div
        class="subSub test"
        :id="
          subSubSection.animation ? 'trigger' + subSubSection.animation?.id : ''
        "
        :class="subSubSection.animation ? 'animationTrigger' : ''"
        :data-figure-hold="subSubSection.animation?.hold"
        :data-figure-room="subSubSection.animation?.room"
      >
        <template
          v-if="
            !subSubSection.paragraphs &&
            subSubSection.type != 'breakVideo' &&
            subSubSection.type != 'breakSection'
          "
        >
          <!-- Interactive widget placed in the prose (OPENBRAIN-21);
               data-timeline-id for the chapter timeline (OPENBRAIN-128) -->
          <WidgetBreakout
            v-if="subSubSection.type === 'widget'"
            :placement="subSubSection.widget"
            :data-timeline-id="subSubSection.id"
          />
          <!-- Inline editing for sub-sub-section text -->
          <EditableBlock
            v-else-if="isCreator"
            :content="subSubSection.text"
            :paragraph-id="subSubSection.id"
            :is-creator="isCreator"
            tag="p"
            class-name="subSubP pt-0"
            @save="handleSave"
            can-figure
          />
          <div
            v-else
            :id="subSubSection.id"
            :data-paragraph-id="subSubSection.id"
            class="subSubP pt-0"
            v-html="subSubSection.text"
          />
        </template>
        <template v-else>
          <slot name="after-paragraph" :paragraph-id="subSubSection.id" />
          <template
            v-for="subSubParagraph in subSubSection.paragraphs"
            :key="subSubParagraph.id"
          >
            <StartEndIcon :paragraph="subSubParagraph" art="start" />
            <div
              :id="
                subSubParagraph.animation
                  ? 'trigger' + subSubParagraph.animation?.id
                  : ''
              "
              :class="subSubParagraph.animation ? 'animationTrigger' : ''"
              :data-figure-hold="subSubParagraph.animation?.hold"
              :data-figure-room="
                subSubParagraph.animation?.room ?? subSubParagraph.room
              "
            >
              <!-- Inline editing for sub-sub-paragraph text -->
              <EditableBlock
                v-if="
                  isCreator &&
                  subSubParagraph.type != 'breakVideo' &&
                  subSubSection.type != 'breakSection'
                "
                :content="subSubParagraph.text"
                :paragraph-id="subSubParagraph.id"
                :is-creator="isCreator"
                tag="p"
                class-name="subSubParP"
                can-figure
                @save="handleSave"
              />
              <div
                v-else-if="
                  subSubParagraph.type != 'breakVideo' &&
                  subSubSection.type != 'breakSection'
                "
                :id="subSubParagraph.id"
                :data-paragraph-id="subSubParagraph.id"
                :key="subSubParagraph.title"
                class="subSubParP"
                v-html="subSubParagraph.text"
              />
              <BreakImages
                v-else-if="subSubParagraph?.type === 'breakVideo'"
                :key="subSubParagraph.text"
                :title="subSubParagraph.title"
                :text="subSubParagraph.text"
                :video="subSubParagraph.video"
                :slug="subSubParagraph.videoSlug || 'placeholder'"
                :data-timeline-id="subSubParagraph.id"
              />
              <BreakSection
                v-else-if="subSubParagraph?.type === 'breakSection'"
                :key="subSubParagraph"
                :content="subSubParagraph"
                :data-timeline-id="subSubParagraph.id"
              />
              <!-- A paragraph's own figure comes before its image, as in the pane, so figure numbers read in order on a phone (OPENBRAIN-79). -->
              <IllustrationInline
                v-if="inlineFigureFor(subSubParagraph)"
                :key="'inline' + subSubParagraph.id"
                :animation-id="inlineFigureFor(subSubParagraph)"
              />
              <InlineImages
                :paragraph="subSubParagraph"
                v-if="subSubParagraph.img"
              />
              <VideoEmbed
                v-if="subSubParagraph.video"
                :video="subSubParagraph.video"
              />
              <FullScreenIllustration
                :key="subSubParagraph.id"
                v-if="subSubParagraph.animationFull"
                :paragraph="subSubParagraph"
              />
            </div>
            <StartEndIcon :paragraph="subSubParagraph" art="end" />
            <slot name="after-paragraph" :paragraph-id="subSubParagraph.id" />
          </template>
        </template>
        <!-- The same rule for a paragraph that is the whole sub-subsection: its figure before its image (OPENBRAIN-81, Direction selectivity before the Starburst picture). -->
        <IllustrationInline
          v-if="inlineFigureFor(subSubSection)"
          :key="'inline' + subSubSection.id"
          :animation-id="inlineFigureFor(subSubSection)"
        />
        <InlineImages :paragraph="subSubSection" v-if="subSubSection.img" />
        <BreakImages
          v-if="subSubSection.type === 'breakVideo'"
          :title="subSubSection.title"
          :text="subSubSection.text"
          :video="subSubSection.video"
          :slug="subSubSection.videoSlug || 'placeholder'"
          :data-timeline-id="subSubSection.id"
        />
        <BreakSection
          v-if="subSubSection.type === 'breakSection'"
          :content="subSubSection"
          :data-timeline-id="subSubSection.id"
        />
        <FullScreenIllustration
          :key="subSubSection.id"
          v-if="subSubSection.animationFull"
          :paragraph="subSubSection"
        />
      </div>
      <StartEndIcon :paragraph="subSubSection" art="end" />
      <slot
        v-if="!subSubSection.paragraphs"
        name="after-paragraph"
        :paragraph-id="subSubSection.id"
      />
    </template>
    <StartEndIcon :paragraph="subParagraph" art="end" />
  </div>
</template>

<script setup>
import { inject, defineAsyncComponent } from "vue";
import StartEndIcon from "../../UI/StartEndIcon.vue";
import FullScreenIllustration from "../Illus/FullScreenIllustration.vue";
import IllustrationInline from "../Illus/IllustrationInline.vue";
import { useInlineFigureFor } from "@/composables/useInlineFigures";
import BreakImages from "./BreakImages.vue";
import BreakSection from "./BreakSection.vue";
import InlineImages from "./InlineImages.vue";
import VideoEmbed from "./VideoEmbed.vue";
// The editor (TipTap, ~400 KB) loads only when a creator edits: readers
// never render it (OPENBRAIN-166).
const EditableBlock = defineAsyncComponent(() => import("./EditableBlock.vue"));
import WidgetBreakout from "./WidgetBreakout.vue";

defineProps({
  subParagraph: Object,
  chapterIndex: Number,
  subIndex: Number,
  isCreator: {
    type: Boolean,
    default: false,
  },
});

// Below the desktop pane's breakpoint, render trigger figures inline.
// Inline below the two-column breakpoint, and inside a floating breakout box
// (it covers the figure pane): OPENBRAIN-91.
// Draw a figure here only where it first appears (below 1024px).
const inlineFigureFor = useInlineFigureFor();

// Inject save handler from parent
const saveContent = inject("saveContent", null);

// Handle save from editable block
// Level-2 subsection paragraphs are ordinary paragraph rows; TextComp's
// saveContent now handles this type (these edits used to be dropped).
const handleSave = ({ paragraphId, content }) =>
  saveContent({ paragraphId, content, type: "subSubParagraph" });
</script>

<style lang="scss" scoped></style>
