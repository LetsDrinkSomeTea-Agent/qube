import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface StepCardProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

export function StepCard({ title, description, children }: StepCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">{children}</CardContent>
    </Card>
  );
}

/** Erklärender Absatz in gedämpfter Farbe, mit `code` für Namen aus der `.env`. */
export function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}
