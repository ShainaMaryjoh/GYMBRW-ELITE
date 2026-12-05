import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;

class DbRead {
    public static void main(String[] args) throws Exception {
        String sql = Files.readString(Path.of(args[0]));
        try (var connection = DriverManager.getConnection(System.getenv().getOrDefault("DB_URL", "jdbc:postgresql://127.0.0.1:5432/gymbrw"),
                System.getenv().getOrDefault("POSTGRES_USER", "gymbrw"), System.getenv("POSTGRES_PASSWORD"))) {
            connection.setReadOnly(true);
            connection.setAutoCommit(false);
            try (var statement = connection.createStatement()) {
                boolean rows = statement.execute(sql);
                do {
                    if (rows) try (var result = statement.getResultSet()) {
                        var metadata = result.getMetaData();
                        for (int i = 1; i <= metadata.getColumnCount(); i++) System.out.printf("%s\t", metadata.getColumnLabel(i));
                        System.out.println();
                        while (result.next()) {
                            for (int i = 1; i <= metadata.getColumnCount(); i++) System.out.printf("%s\t", result.getObject(i));
                            System.out.println();
                        }
                        System.out.println();
                    }
                    rows = statement.getMoreResults();
                } while (rows || statement.getUpdateCount() != -1);
            } finally { connection.rollback(); }
        }
    }
}
