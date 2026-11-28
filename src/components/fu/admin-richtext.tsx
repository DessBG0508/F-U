"use client";

import Link from "@tiptap/extension-link";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Editor de texto enriquecido del panel admin (TipTap v3).
 * Controlado: recibe HTML y lo devuelve por onChange ("" cuando está vacío).
 * La sincronización externa usa emitUpdate:false + comparación de igualdad
 * para no pelear con la escritura del usuario.
 */

const CONTENT_CLASSES = [
  "fu-prose min-h-full focus:outline-none px-3 py-2",
  "text-[13.5px] leading-relaxed text-ink",
  "[&_a]:font-medium [&_a]:text-gold-deep [&_a]:underline",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-gold/50 [&_blockquote]:pl-3 [&_blockquote]:italic",
  "[&_code]:rounded [&_code]:bg-pearl-deep/60 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px]",
  "[&_h2]:my-2.5 [&_h2]:font-serif [&_h2]:text-[17px] [&_h2]:font-semibold",
  "[&_h3]:my-2 [&_h3]:font-serif [&_h3]:text-[15px] [&_h3]:font-semibold",
  "[&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5",
  "[&_p]:my-1.5",
  "[&_strong]:font-semibold",
  "[&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5",
].join(" ");

function ToolButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      /* preventDefault evita perder la selección del editor al hacer clic */
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "focusable flex h-8 w-8 items-center justify-center rounded-full border transition-colors duration-200 disabled:opacity-40",
        active
          ? "border-gold bg-gold-soft/40 text-gold-deep"
          : "border-transparent bg-white/70 text-ink/70 hover:border-gold/40 hover:text-gold-deep"
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

export function RichTextEditor({
  label,
  value,
  onChange,
  minHeight = 120,
  className,
}: {
  label?: string;
  value: string;
  onChange: (html: string) => void;
  minHeight?: number;
  className?: string;
}) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  /* StarterKit v3 ya incluye Link → se desactiva para configurarlo aparte
     y evitar el error de nombres de extensión duplicados. */
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }),
      Link.configure({ openOnClick: false, autolink: true }),
    ],
    content: value || "",
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: CONTENT_CLASSES,
        "aria-label": label ?? "Editor de texto enriquecido",
      },
    },
    onUpdate: ({ editor: instance }) => {
      onChangeRef.current(instance.isEmpty ? "" : instance.getHTML());
    },
  });

  /* Sincroniza cambios externos del valor (p. ej. reinicio del borrador). */
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value || "", { emitUpdate: false });
    }
  }, [value, editor]);

  const setLink = () => {
    if (!editor) return;
    const url = window.prompt(
      "URL del enlace",
      editor.getAttributes("link").href ?? "https://"
    );
    if (url === null) return;
    const trimmed = url.trim();
    if (trimmed === "") {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().setLink({ href: trimmed }).run();
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
          {label}
        </span>
      )}
      {editor && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 rounded-t-xl border border-b-0 border-ink/15 bg-pearl/85 px-2 py-1.5 backdrop-blur">
          <ToolButton
            icon={Bold}
            label="Negrita"
            onClick={() => editor.chain().focus().toggleBold().run()}
            active={editor.isActive("bold")}
          />
          <ToolButton
            icon={Italic}
            label="Cursiva"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            active={editor.isActive("italic")}
          />
          <ToolButton
            icon={Heading2}
            label="Título"
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
            active={editor.isActive("heading", { level: 2 })}
          />
          <ToolButton
            icon={Heading3}
            label="Subtítulo"
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
            active={editor.isActive("heading", { level: 3 })}
          />
          <ToolButton
            icon={List}
            label="Lista con viñetas"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            active={editor.isActive("bulletList")}
          />
          <ToolButton
            icon={ListOrdered}
            label="Lista numerada"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            active={editor.isActive("orderedList")}
          />
          <span aria-hidden className="mx-1 h-5 w-px bg-ink/10" />
          <ToolButton
            icon={Link2}
            label="Insertar enlace"
            onClick={setLink}
            active={editor.isActive("link")}
          />
          <ToolButton
            icon={Link2Off}
            label="Quitar enlace"
            onClick={() => editor.chain().focus().unsetLink().run()}
          />
          <span aria-hidden className="mx-1 h-5 w-px bg-ink/10" />
          <ToolButton
            icon={RemoveFormatting}
            label="Limpiar formato"
            onClick={() => editor.chain().focus().unsetAllMarks().run()}
          />
          <ToolButton
            icon={Undo2}
            label="Deshacer"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
          />
          <ToolButton
            icon={Redo2}
            label="Rehacer"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
          />
        </div>
      )}
      <div
        style={{ minHeight }}
        className="overflow-y-auto rounded-b-xl border border-ink/15 bg-white"
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
