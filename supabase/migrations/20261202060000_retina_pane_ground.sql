-- OPENBRAIN-106: shared site-template opt-in, preserving all author content.
-- Deploy the pane-ground bridge first; old hosts ignore this opt-in safely.
do $migration$
declare
  slug_value text;
  source_html text;
  ground_style constant text := $ground$
<!-- Open Brain book (OPENBRAIN-106): the site theme shares its host pane ground. -->
<style>
html[data-ob-pane-ground].tob-site { --tob-stage: var(--ob-pane-ground) !important; }
html[data-ob-pane-ground].tob-site .tob-canvas { background: var(--ob-pane-ground) !important; }
</style>
$ground$;
begin
  foreach slug_value in array array['retina-center-surround', 'retina-direction-selectivity', 'retina-light-sensitive-ganglion-cells', 'retina-object-motion-sensitivity', 'retina-on-off-bipolar-cells', 'retina-photoreceptors', 'retina-phototransduction', 'retina-pupillary-light-reflex', 'retina-refraction-errors', 'retina-retinal-cell-types', 'retina-rod-vs-cone-circuits', 'retina-synaptic-architecture', 'retina-visual-cycle'] loop
    select html into source_html from public.widget_uploads where slug = slug_value for update;
    if not found then raise exception 'Missing pane template: %', slug_value; end if;
    if strpos(source_html, ground_style) > 0 then continue; end if;
    if strpos(source_html, 'OPENBRAIN-106') > 0 or
       strpos(source_html, '--tob-stage: #F3F4F6') = 0 or
       (length(source_html) - length(replace(source_html, '</head>', ''))) / length('</head>') <> 1 then
      raise exception 'Pane template changed: %', slug_value;
    end if;
    update public.widget_uploads set html = replace(source_html, '</head>', ground_style || '</head>'), updated_at = now() where slug = slug_value;
  end loop;
end
$migration$;
