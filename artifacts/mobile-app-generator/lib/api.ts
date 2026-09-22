const modelSchema = z.object({
  id: z.string(),
  label: z.string(),
  provider: z.enum(["anthropic", "google", "openai"]),
  status: z.enum(["active", "coming_soon"]),
  recommended: z.boolean(),
});
const modelCatalogSchema = z.object({ models: z.array(modelSchema) });

export type ModelDefinition = z.infer<typeof modelSchema>;
export type ModelCatalog = z.infer<typeof modelCatalogSchema>;

// inside the `api` object, alongside getTemplates:
getModels(options: CallOptions = {}): Promise<ModelCatalog> {
  return request({
    ...options,
    method: "GET",
    path: "/api/models",
    auth: true,
    parse: expectShape(modelCatalogSchema),
  });
},
