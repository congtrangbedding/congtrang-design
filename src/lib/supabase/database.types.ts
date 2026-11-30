
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "_ExpertRuleToProductLine": {
                  Row: {
                    "A": string,"B": string
                  }
                  ComputedFields: never
                  Insert: {
                    "A": string,"B": string
                  }
                  Update: {
                    "A"?: string,"B"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "_ExpertRuleToProductLine_A_fkey"
      columns: ["A"]
isOneToOne: false
      referencedRelation: "ExpertRule"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "_ExpertRuleToProductLine_B_fkey"
      columns: ["B"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    }
                  ]
                },"_RuleSourceEvaluations": {
                  Row: {
                    "A": string,"B": string
                  }
                  ComputedFields: never
                  Insert: {
                    "A": string,"B": string
                  }
                  Update: {
                    "A"?: string,"B"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "_RuleSourceEvaluations_A_fkey"
      columns: ["A"]
isOneToOne: false
      referencedRelation: "ExpertEvaluation"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "_RuleSourceEvaluations_B_fkey"
      columns: ["B"]
isOneToOne: false
      referencedRelation: "ExpertRule"
      referencedColumns: ["id"]
    }
                  ]
                },"ApplicationSetting": {
                  Row: {
                    "key": string,"updatedAt": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updatedAt"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updatedAt"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"AppMember": {
                  Row: {
                    "createdAt": string,"role": string,"userId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "createdAt"?: string,"role"?: string,"userId": string
                  }
                  Update: {
                    "createdAt"?: string,"role"?: string,"userId"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ExpertEvaluation": {
                  Row: {
                    "aestheticScore": number | null,"code": string | null,"comment": string | null,"commercialScore": number | null,"confidence": Database["public"]['Enums']["Confidence"] | null,"createdAt": string,"evaluatorType": Database["public"]['Enums']["EvaluatorType"],"id": string,"negativeSignals": (string)[] | null,"overallScore": number | null,"positiveSignals": (string)[] | null,"referenceArtworkId": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aestheticScore"?: number | null,"code"?: string | null,"comment"?: string | null,"commercialScore"?: number | null,"confidence"?: Database["public"]['Enums']["Confidence"] | null,"createdAt"?: string,"evaluatorType": Database["public"]['Enums']["EvaluatorType"],"id"?: string,"negativeSignals"?: (string)[] | null,"overallScore"?: number | null,"positiveSignals"?: (string)[] | null,"referenceArtworkId": string
                  }
                  Update: {
                    "aestheticScore"?: number | null,"code"?: string | null,"comment"?: string | null,"commercialScore"?: number | null,"confidence"?: Database["public"]['Enums']["Confidence"] | null,"createdAt"?: string,"evaluatorType"?: Database["public"]['Enums']["EvaluatorType"],"id"?: string,"negativeSignals"?: (string)[] | null,"overallScore"?: number | null,"positiveSignals"?: (string)[] | null,"referenceArtworkId"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ExpertEvaluation_referenceArtworkId_fkey"
      columns: ["referenceArtworkId"]
isOneToOne: false
      referencedRelation: "ReferenceArtwork"
      referencedColumns: ["id"]
    }
                  ]
                },"ExpertRule": {
                  Row: {
                    "changeNote": string | null,"createdAt": string,"id": string,"isCurrent": boolean,"rationale": string | null,"ruleCode": string,"statement": string,"status": Database["public"]['Enums']["RuleStatus"],"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "changeNote"?: string | null,"createdAt"?: string,"id"?: string,"isCurrent"?: boolean,"rationale"?: string | null,"ruleCode": string,"statement": string,"status"?: Database["public"]['Enums']["RuleStatus"],"version": number
                  }
                  Update: {
                    "changeNote"?: string | null,"createdAt"?: string,"id"?: string,"isCurrent"?: boolean,"rationale"?: string | null,"ruleCode"?: string,"statement"?: string,"status"?: Database["public"]['Enums']["RuleStatus"],"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"ProductLine": {
                  Row: {
                    "code": string,"createdAt": string,"description": string | null,"id": string,"nameVi": string,"sortOrder": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"createdAt"?: string,"description"?: string | null,"id"?: string,"nameVi": string,"sortOrder": number
                  }
                  Update: {
                    "code"?: string,"createdAt"?: string,"description"?: string | null,"id"?: string,"nameVi"?: string,"sortOrder"?: number
                  }
                  Relationships: [
                    
                  ]
                },"ReferenceArtwork": {
                  Row: {
                    "classification": Database["public"]['Enums']["ReferenceClassification"],"collection": string | null,"createdAt": string,"fileSizeBytes": number | null,"goldenCode": string | null,"height": number | null,"id": string,"imageStatus": Database["public"]['Enums']["ImageStatus"],"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],"mimeType": string | null,"notes": string | null,"originalFilename": string | null,"previewKey": string | null,"previewSizeBytes": number | null,"productLineId": string,"salesValidation": Database["public"]['Enums']["ValidationStatus"],"sha256": string | null,"storageKey": string | null,"style": string | null,"tags": (string)[] | null,"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],"thumbKey": string | null,"title": string,"updatedAt": string,"uploadedAt": string | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "classification"?: Database["public"]['Enums']["ReferenceClassification"],"collection"?: string | null,"createdAt"?: string,"fileSizeBytes"?: number | null,"goldenCode"?: string | null,"height"?: number | null,"id"?: string,"imageStatus"?: Database["public"]['Enums']["ImageStatus"],"legalExclusivity"?: Database["public"]['Enums']["ValidationStatus"],"mimeType"?: string | null,"notes"?: string | null,"originalFilename"?: string | null,"previewKey"?: string | null,"previewSizeBytes"?: number | null,"productLineId": string,"salesValidation"?: Database["public"]['Enums']["ValidationStatus"],"sha256"?: string | null,"storageKey"?: string | null,"style"?: string | null,"tags"?: (string)[] | null,"technicalPrintStatus"?: Database["public"]['Enums']["ValidationStatus"],"thumbKey"?: string | null,"title": string,"updatedAt"?: string,"uploadedAt"?: string | null,"width"?: number | null
                  }
                  Update: {
                    "classification"?: Database["public"]['Enums']["ReferenceClassification"],"collection"?: string | null,"createdAt"?: string,"fileSizeBytes"?: number | null,"goldenCode"?: string | null,"height"?: number | null,"id"?: string,"imageStatus"?: Database["public"]['Enums']["ImageStatus"],"legalExclusivity"?: Database["public"]['Enums']["ValidationStatus"],"mimeType"?: string | null,"notes"?: string | null,"originalFilename"?: string | null,"previewKey"?: string | null,"previewSizeBytes"?: number | null,"productLineId"?: string,"salesValidation"?: Database["public"]['Enums']["ValidationStatus"],"sha256"?: string | null,"storageKey"?: string | null,"style"?: string | null,"tags"?: (string)[] | null,"technicalPrintStatus"?: Database["public"]['Enums']["ValidationStatus"],"thumbKey"?: string | null,"title"?: string,"updatedAt"?: string,"uploadedAt"?: string | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ReferenceArtwork_productLineId_fkey"
      columns: ["productLineId"]
isOneToOne: false
      referencedRelation: "ProductLine"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "app_health":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"attach_original_image":
{ Args: { "p_id": string,"p_image": Json }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_founder_evaluation":
{ Args: { "p_aesthetic_score": number,"p_comment"?: string,"p_commercial_score": number,"p_confidence": Database["public"]['Enums']["Confidence"],"p_negative_signals"?: (string)[],"p_positive_signals"?: (string)[],"p_reference_id": string }; Returns: {
              "aestheticScore": number | null,
"code": string | null,
"comment": string | null,
"commercialScore": number | null,
"confidence": Database["public"]['Enums']["Confidence"] | null,
"createdAt": string,
"evaluatorType": Database["public"]['Enums']["EvaluatorType"],
"id": string,
"negativeSignals": (string)[] | null,
"overallScore": number | null,
"positiveSignals": (string)[] | null,
"referenceArtworkId": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertEvaluation"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_reference":
{ Args: { "p_classification": Database["public"]['Enums']["ReferenceClassification"],"p_collection"?: string,"p_image"?: Json,"p_notes"?: string,"p_product_line_code": string,"p_style"?: string,"p_tags"?: (string)[],"p_title": string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_rule":
{ Args: { "p_product_line_codes"?: (string)[],"p_rationale"?: string,"p_source_evaluation_ids"?: (string)[],"p_statement": string }; Returns: {
              "changeNote": string | null,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"rationale": string | null,
"ruleCode": string,
"statement": string,
"status": Database["public"]['Enums']["RuleStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertRule"
        isOneToOne: false
        isSetofReturn: true
      } },
"is_app_member":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"knowledge_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"revise_rule":
{ Args: { "p_change_note": string,"p_product_line_codes"?: (string)[],"p_rationale"?: string,"p_rule_code": string,"p_source_evaluation_ids"?: (string)[],"p_statement": string }; Returns: {
              "changeNote": string | null,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"rationale": string | null,
"ruleCode": string,
"statement": string,
"status": Database["public"]['Enums']["RuleStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertRule"
        isOneToOne: false
        isSetofReturn: true
      } },
"search_references":
{ Args: { "p_classification"?: Database["public"]['Enums']["ReferenceClassification"],"p_image_status"?: Database["public"]['Enums']["ImageStatus"],"p_product_line"?: string,"p_q"?: string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_rule_status":
{ Args: { "p_rule_code": string,"p_status": Database["public"]['Enums']["RuleStatus"] }; Returns: {
              "changeNote": string | null,
"createdAt": string,
"id": string,
"isCurrent": boolean,
"rationale": string | null,
"ruleCode": string,
"statement": string,
"status": Database["public"]['Enums']["RuleStatus"],
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ExpertRule"
        isOneToOne: false
        isSetofReturn: true
      } },
"update_reference_metadata":
{ Args: { "p_classification": Database["public"]['Enums']["ReferenceClassification"],"p_collection"?: string,"p_id": string,"p_notes"?: string,"p_product_line_code": string,"p_style"?: string,"p_tags"?: (string)[],"p_title": string }; Returns: {
              "classification": Database["public"]['Enums']["ReferenceClassification"],
"collection": string | null,
"createdAt": string,
"fileSizeBytes": number | null,
"goldenCode": string | null,
"height": number | null,
"id": string,
"imageStatus": Database["public"]['Enums']["ImageStatus"],
"legalExclusivity": Database["public"]['Enums']["ValidationStatus"],
"mimeType": string | null,
"notes": string | null,
"originalFilename": string | null,
"previewKey": string | null,
"previewSizeBytes": number | null,
"productLineId": string,
"salesValidation": Database["public"]['Enums']["ValidationStatus"],
"sha256": string | null,
"storageKey": string | null,
"style": string | null,
"tags": (string)[] | null,
"technicalPrintStatus": Database["public"]['Enums']["ValidationStatus"],
"thumbKey": string | null,
"title": string,
"updatedAt": string,
"uploadedAt": string | null,
"width": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "ReferenceArtwork"
        isOneToOne: false
        isSetofReturn: true
      } }
          }
          Enums: {
            "Confidence": "LOW"|"MEDIUM"|"HIGH"|"VERY_HIGH","EvaluatorType": "FOUNDER"|"AI_HISTORICAL","ImageStatus": "AWAITING_UPLOAD"|"UPLOADED","ReferenceClassification": "GOLDEN_REFERENCE"|"POSITIVE_REFERENCE"|"NEGATIVE_REFERENCE"|"GENERAL_REFERENCE","RuleStatus": "PROPOSED"|"CONFIRMED"|"ARCHIVED","ValidationStatus": "PENDING"|"PASSED"|"FAILED"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "Confidence": ["LOW", "MEDIUM", "HIGH", "VERY_HIGH"],"EvaluatorType": ["FOUNDER", "AI_HISTORICAL"],"ImageStatus": ["AWAITING_UPLOAD", "UPLOADED"],"ReferenceClassification": ["GOLDEN_REFERENCE", "POSITIVE_REFERENCE", "NEGATIVE_REFERENCE", "GENERAL_REFERENCE"],"RuleStatus": ["PROPOSED", "CONFIRMED", "ARCHIVED"],"ValidationStatus": ["PENDING", "PASSED", "FAILED"]
          }
        }
} as const
