package vn.antam.clinic;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.HashSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:catalog-startup;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa",
    "spring.datasource.password=",
    "clinic.uploads-path=./target/test-uploads",
    "server.address=127.0.0.1"
})
class CatalogStartupTest {
    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void localDevelopmentConsoleOpensWithoutExposingPatientApi() {
        var console = http.getForEntity("/h2-console/", String.class);
        assertThat(console.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(console.getBody()).contains("H2 Console");
        assertThat(console.getHeaders().getFirst("X-Frame-Options")).isEqualTo("SAMEORIGIN");
        assertThat(http.getForEntity("/api/v1/insurance", String.class).getStatusCode())
            .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void startsAndServesPackagedCatalogWithValidReferences() {
        var doctorResponse = http.getForEntity("/api/v1/doctors", JsonNode.class);
        var departmentResponse = http.getForEntity("/api/v1/departments", JsonNode.class);
        assertThat(doctorResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(departmentResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode doctors = doctorResponse.getBody();
        JsonNode departments = departmentResponse.getBody();
        assertThat(doctors).isNotNull();
        assertThat(departments).isNotNull();
        assertThat(doctors.isArray()).isTrue();
        assertThat(departments.isArray()).isTrue();
        assertThat(doctors.size()).isPositive();
        assertThat(departments.size()).isPositive();

        Set<String> doctorIds = uniqueIds(doctors);
        uniqueIds(departments);
        Set<String> assignedDoctors = new HashSet<>();
        for (JsonNode department : departments) {
            assertThat(department.path("doctorIds").isArray()).isTrue();
            for (JsonNode doctorId : department.path("doctorIds")) {
                assertThat(doctorIds).contains(doctorId.asText());
                assignedDoctors.add(doctorId.asText());
            }
        }
        assertThat(assignedDoctors).containsExactlyInAnyOrderElementsOf(doctorIds);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM doctor_locks", Integer.class))
            .isEqualTo(doctorIds.size());
        assertThat(http.getForEntity("/actuator/health", JsonNode.class).getBody().path("status").asText())
            .isEqualTo("UP");
    }

    private static Set<String> uniqueIds(JsonNode items) {
        Set<String> ids = new HashSet<>();
        for (JsonNode item : items) {
            String id = item.path("id").asText();
            assertThat(id).isNotBlank();
            assertThat(ids.add(id)).as("unique catalog id %s", id).isTrue();
        }
        return ids;
    }
}
