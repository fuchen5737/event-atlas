import { type Static, Type } from "@sinclair/typebox";

const closed = { additionalProperties: false } as const;

const GeometrySchema = Type.Object(
  { type: Type.String(), coordinates: Type.Unknown() },
  { additionalProperties: true },
);

const LayerStyleSchema = Type.Object(
  {
    color: Type.Optional(Type.String()),
    opacity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    width: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
    dash: Type.Optional(Type.Array(Type.Number({ minimum: 0 }))),
    size: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
    label: Type.Optional(Type.Union([Type.Literal("none"), Type.Literal("always"), Type.Literal("auto")])),
  },
  closed,
);

export const EntitySchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    name: Type.String({ minLength: 1 }),
    kind: Type.String({ minLength: 1 }),
    color: Type.Optional(Type.String()),
    description: Type.Optional(Type.String()),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  },
  closed,
);

export const PlaceSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    name: Type.String({ minLength: 1 }),
    coords: Type.Optional(Type.Tuple([Type.Number(), Type.Number()])),
    geometry: Type.Optional(GeometrySchema),
    parentId: Type.Optional(Type.String()),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  },
  closed,
);

export const MediaRefSchema = Type.Object(
  {
    type: Type.Union([Type.Literal("image"), Type.Literal("video")]),
    src: Type.String({ minLength: 1 }),
    alt: Type.Optional(Type.String()),
    credit: Type.Optional(Type.String()),
    sourceId: Type.Optional(Type.String()),
  },
  closed,
);

export const AtlasEventSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    time: Type.String({ minLength: 1 }),
    endTime: Type.Optional(Type.String({ minLength: 1 })),
    placeId: Type.Optional(Type.String()),
    geometry: Type.Optional(GeometrySchema),
    type: Type.String({ minLength: 1 }),
    title: Type.String({ minLength: 1 }),
    summary: Type.Optional(Type.String()),
    entityIds: Type.Optional(Type.Array(Type.String())),
    magnitude: Type.Optional(Type.Number()),
    media: Type.Optional(Type.Array(MediaRefSchema)),
    sourceIds: Type.Optional(Type.Array(Type.String())),
    tags: Type.Optional(Type.Array(Type.String())),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  },
  closed,
);

export const RouteSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    entityId: Type.Optional(Type.String()),
    mode: Type.Union([Type.Literal("line"), Type.Literal("arrow"), Type.Literal("flow")]),
    points: Type.Array(
      Type.Object(
        {
          time: Type.String({ minLength: 1 }),
          coords: Type.Tuple([Type.Number(), Type.Number()]),
        },
        closed,
      ),
      { minItems: 2 },
    ),
    style: Type.Optional(LayerStyleSchema),
    sourceIds: Type.Optional(Type.Array(Type.String())),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  },
  closed,
);

export const RegionSeriesSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    placeId: Type.Optional(Type.String()),
    geometry: Type.Optional(GeometrySchema),
    scale: Type.Object(
      {
        type: Type.Union([Type.Literal("categorical"), Type.Literal("sequential")]),
        stops: Type.Array(
          Type.Object({ value: Type.Union([Type.String(), Type.Number()]), color: Type.String() }, closed),
        ),
      },
      closed,
    ),
    states: Type.Array(
      Type.Object(
        {
          time: Type.String({ minLength: 1 }),
          value: Type.Union([Type.String(), Type.Number()]),
          entityId: Type.Optional(Type.String()),
          label: Type.Optional(Type.String()),
        },
        closed,
      ),
      { minItems: 1 },
    ),
    sourceIds: Type.Optional(Type.Array(Type.String())),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  },
  closed,
);

export const LayerSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    kind: Type.Union([Type.Literal("points"), Type.Literal("routes"), Type.Literal("regions")]),
    from: Type.Union([Type.Literal("events"), Type.Literal("routes"), Type.Literal("regions")]),
    filter: Type.Optional(
      Type.Object(
        {
          types: Type.Optional(Type.Array(Type.String())),
          entityIds: Type.Optional(Type.Array(Type.String())),
          tags: Type.Optional(Type.Array(Type.String())),
        },
        closed,
      ),
    ),
    style: Type.Optional(LayerStyleSchema),
    visible: Type.Optional(Type.Boolean()),
  },
  closed,
);

export const StorySchema = Type.Object(
  {
    auto: Type.Optional(
      Type.Object(
        {
          gapMs: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
          maxScenes: Type.Optional(Type.Integer({ minimum: 1 })),
          minSceneSeconds: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
          maxSceneSeconds: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
        },
        closed,
      ),
    ),
    scenes: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Type.String({ minLength: 1 }),
            from: Type.String({ minLength: 1 }),
            to: Type.String({ minLength: 1 }),
            title: Type.Optional(Type.String()),
            subtitle: Type.Optional(Type.String()),
            caption: Type.Optional(Type.String()),
            layers: Type.Optional(Type.Array(Type.String())),
            camera: Type.Optional(
              Type.Object(
                {
                  bbox: Type.Optional(
                    Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()]),
                  ),
                  center: Type.Optional(Type.Tuple([Type.Number(), Type.Number()])),
                  zoom: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
                },
                closed,
              ),
            ),
            durationSeconds: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
          },
          closed,
        ),
      ),
    ),
  },
  closed,
);

export const SourceSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    title: Type.String({ minLength: 1 }),
    url: Type.Optional(Type.String()),
    author: Type.Optional(Type.String()),
    license: Type.Optional(Type.String()),
    accessedAt: Type.Optional(Type.String()),
  },
  closed,
);

export const BasemapSchema = Type.Object(
  {
    kind: Type.Union([Type.Literal("geojson"), Type.Literal("raster")]),
    src: Type.String({ minLength: 1 }),
    attribution: Type.Optional(Type.String()),
    bbox: Type.Optional(Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()])),
  },
  closed,
);

export const ProjectSchema = Type.Object(
  {
    id: Type.String({ minLength: 1 }),
    version: Type.Literal(1),
    title: Type.String({ minLength: 1 }),
    summary: Type.Optional(Type.String()),
    time: Type.Object(
      { start: Type.String({ minLength: 1 }), end: Type.String({ minLength: 1 }) },
      closed,
    ),
    map: Type.Object(
      {
        bbox: Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()]),
        projection: Type.Union([Type.Literal("equirectangular"), Type.Literal("mercator"), Type.Literal("albers")]),
        projectionParams: Type.Optional(Type.Record(Type.String(), Type.Number())),
        basemap: BasemapSchema,
      },
      closed,
    ),
    entities: Type.Array(EntitySchema),
    places: Type.Array(PlaceSchema),
    events: Type.Array(AtlasEventSchema),
    routes: Type.Array(RouteSchema),
    regions: Type.Array(RegionSeriesSchema),
    layers: Type.Array(LayerSchema),
    story: Type.Optional(StorySchema),
    sources: Type.Array(SourceSchema),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
  },
  closed,
);

export type Geometry = Static<typeof GeometrySchema>;
export type Entity = Static<typeof EntitySchema>;
export type Place = Static<typeof PlaceSchema>;
export type AtlasEvent = Static<typeof AtlasEventSchema>;
export type Route = Static<typeof RouteSchema>;
export type RegionSeries = Static<typeof RegionSeriesSchema>;
export type Layer = Static<typeof LayerSchema>;
export type Story = Static<typeof StorySchema>;
export type Source = Static<typeof SourceSchema>;
export type MediaRef = Static<typeof MediaRefSchema>;
export type BasemapRef = Static<typeof BasemapSchema>;
export type LayerStyle = Static<typeof LayerStyleSchema>;
export type AtlasProject = Static<typeof ProjectSchema>;
